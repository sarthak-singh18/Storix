package com.storix.replication;

import com.storix.api.StorageException;
import com.storix.cluster.*;
import com.storix.domain.Models.*;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import com.storix.storage.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class WriteCoordinator {

  private final MetadataStore db;
  private final MembershipService members;
  private final NodeTransport transport;
  private final EventService events;
  private final ClusterMutex mutex;
  private final ReplicaCatalog catalog;

  public WriteCoordinator(
    MetadataStore db,
    MembershipService members,
    NodeTransport transport,
    EventService events,
    ClusterMutex mutex,
    ReplicaCatalog catalog
  ) {
    this.db = db;
    this.members = members;
    this.transport = transport;
    this.events = events;
    this.mutex = mutex;
    this.catalog = catalog;
  }

  public ObjectView write(
    String id,
    Long expected,
    String name,
    String type,
    Path file,
    boolean deleted
  ) throws Exception {
    mutex.lock();
    try {
      long version = 1;
      if (id == null) id = UUID.randomUUID().toString();
      else {
        var current = db.object(id);
        if (current.deleted()) throw StorageException.notFound(
          "Object has been deleted"
        );
        if (
          expected == null || expected != current.version()
        ) throw new StorageException(
          HttpStatus.CONFLICT,
          "Version conflict: supply If-Match: \"" + current.version() + "\""
        );
        version = current.version() + 1;
        if (deleted) {
          name = current.name();
          type = current.contentType();
        }
      }
      var v = new ObjectVersion(
        id,
        version,
        name,
        type,
        Files.size(file),
        FileIntegrity.checksum(file),
        Instant.now().toString(),
        deleted
      );
      var policy = db.policy();
      var owners = members.ring().owners(id, policy.n());
      var staged = new ArrayList<Replica>();
      var successful = new HashSet<String>();
      var missing = new ArrayList<String>();
      for (String owner : owners) {
        if (attempt(owner, v, file)) {
          staged.add(replica(v, owner, null));
          successful.add(owner);
        } else missing.add(owner);
      }
      for (String target : missing) {
        staged.add(new Replica(id, version, target, "MISSING", null, null));
        for (String fallback : members.ring().owners(id, db.nodes().size())) {
          if (
            owners.contains(fallback) || successful.contains(fallback)
          ) continue;
          if (attempt(fallback, v, file)) {
            staged.add(replica(v, fallback, target));
            successful.add(fallback);
            break;
          }
        }
      }
      if (successful.size() < policy.w()) {
        rollback(v, successful);
        events.emit(
          "QUORUM_FAILED",
          "ERROR",
          "replication",
          null,
          id,
          "Write rejected: " +
            successful.size() +
            " acknowledgements; W=" +
            policy.w() +
            " required",
          v.size()
        );
        throw StorageException.unavailable(
          "Write quorum unavailable: " +
            successful.size() +
            " / " +
            policy.w() +
            " acknowledgements. Object was not committed."
        );
      }
      try {
        db.commit(v, staged);
      } catch (Exception e) {
        rollback(v, successful);
        throw e;
      }
      for (var r : staged)
        if (r.hintTarget() != null) events.emit(
          "HINT_STORED",
          "WARN",
          "handoff",
          r.nodeId(),
          id,
          "Durable hint on " + r.nodeId() + " for " + r.hintTarget(),
          v.size()
        );
      events.emit(
        deleted ? "DELETE" : "UPLOAD",
        "INFO",
        "objects",
        null,
        id,
        (deleted ? "Tombstone committed for " : "Committed ") +
          name +
          " v" +
          version +
          " · " +
          successful.size() +
          " acknowledgements · W=" +
          policy.w(),
        v.size()
      );
      return catalog.view(v);
    } finally {
      mutex.unlock();
    }
  }

  private boolean attempt(String nodeId, ObjectVersion v, Path file) {
    var node = db.node(nodeId);
    if (!MembershipService.available(node)) return false;
    try {
      transport.put(node, v, file);
      events.emit(
        "REPLICA_WRITTEN",
        "INFO",
        "replication",
        nodeId,
        v.id(),
        "Replica v" + v.version() + " acknowledged on disk",
        v.size()
      );
      return true;
    } catch (Exception e) {
      events.emit(
        "REPLICA_FAILED",
        "WARN",
        "replication",
        nodeId,
        v.id(),
        "Replica write failed: " + e.getMessage(),
        0
      );
      return false;
    }
  }

  private void rollback(ObjectVersion v, Set<String> nodes) {
    for (String id : nodes)
      try {
        transport.delete(db.node(id), v);
      } catch (Exception e) {
        events.emit(
          "ORPHAN_REPLICA",
          "WARN",
          "replication",
          id,
          v.id(),
          "Uncommitted replica could not be removed; never visible to readers",
          0
        );
      }
  }

  public static Replica replica(ObjectVersion v, String node, String target) {
    return new Replica(
      v.id(),
      v.version(),
      node,
      "VERIFIED",
      target,
      Instant.now().toString()
    );
  }
}
