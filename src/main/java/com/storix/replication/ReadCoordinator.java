package com.storix.replication;

import com.storix.api.StorageException;
import com.storix.cluster.*;
import com.storix.domain.Models.*;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import com.storix.storage.*;
import java.nio.file.Path;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class ReadCoordinator {

  public record ReadResult(
    ObjectVersion metadata,
    Path file,
    int acknowledgements,
    boolean degraded
  ) {}

  private final MetadataStore db;
  private final NodeTransport transport;
  private final EventService events;
  private final RepairEngine repair;
  private final ClusterMutex mutex;

  public ReadCoordinator(
    MetadataStore db,
    NodeTransport transport,
    EventService events,
    RepairEngine repair,
    ClusterMutex mutex
  ) {
    this.db = db;
    this.transport = transport;
    this.events = events;
    this.repair = repair;
    this.mutex = mutex;
  }

  public ReadResult read(String id, Long version) {
    mutex.lock();
    Path source = null;
    try {
      if (db.object(id).deleted()) throw StorageException.notFound(
        "Object has a deletion tombstone"
      );
      var v = version == null ? db.object(id) : db.version(id, version);
      if (v.deleted()) throw StorageException.notFound(
        "Version has been deleted"
      );
      int acknowledgements = 0;
      boolean damage = false;
      for (var r : db.replicas(id, v.version())) {
        var node = db.node(r.nodeId());
        if (!MembershipService.available(node)) {
          damage = true;
          continue;
        }
        Path copy = null;
        try {
          copy = transport.get(node, v);
          acknowledgements++;
          db.replica(WriteCoordinator.replica(v, node.id(), r.hintTarget()));
          if (source == null) {
            source = copy;
            copy = null;
          }
        } catch (NodeTransport.ReplicaCorruptException e) {
          damage = true;
          db.replica(
            new Replica(
              id,
              v.version(),
              node.id(),
              "CORRUPT",
              r.hintTarget(),
              java.time.Instant.now().toString()
            )
          );
          events.emit(
            "CORRUPTION_DETECTED",
            "ERROR",
            "integrity",
            node.id(),
            id,
            "Read rejected corrupt replica; verified copies only",
            0
          );
        } catch (Exception e) {
          damage = true;
          db.replica(
            new Replica(
              id,
              v.version(),
              node.id(),
              "MISSING",
              r.hintTarget(),
              null
            )
          );
        } finally {
          FileIntegrity.delete(copy);
        }
      }
      int required = db.policy().r();
      if (acknowledgements < required) {
        // Repair from any valid source, but this read must still satisfy its original quorum.
        if (source != null) repair.reconcile(v);
        events.emit(
          "READ_QUORUM_FAILED",
          "WARN",
          "objects",
          null,
          id,
          "Read rejected: " +
            acknowledgements +
            " / R=" +
            required +
            " verified replicas",
          0
        );
        throw StorageException.unavailable(
          "Read quorum unavailable: " +
            acknowledgements +
            " / " +
            required +
            " verified replicas. Retry after repair."
        );
      }
      boolean degraded = damage || acknowledgements < db.policy().n();
      if (damage) repair.reconcile(v);
      events.emit(
        "DOWNLOAD",
        "INFO",
        "objects",
        null,
        id,
        "Read " +
          v.name() +
          " v" +
          v.version() +
          " · " +
          acknowledgements +
          " verified replicas" +
          (degraded ? " · degraded" : ""),
        v.size()
      );
      Path result = source;
      source = null;
      return new ReadResult(v, result, acknowledgements, degraded);
    } finally {
      FileIntegrity.delete(source);
      mutex.unlock();
    }
  }
}
