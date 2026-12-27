package com.storix.replication;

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
public class RepairEngine {

  private final MetadataStore db;
  private final MembershipService members;
  private final NodeTransport transport;
  private final EventService events;
  private final ClusterMutex mutex;

  public RepairEngine(
    MetadataStore db,
    MembershipService members,
    NodeTransport transport,
    EventService events,
    ClusterMutex mutex
  ) {
    this.db = db;
    this.members = members;
    this.transport = transport;
    this.events = events;
    this.mutex = mutex;
  }

  public boolean reconcile(ObjectVersion v) {
    mutex.lock();
    Path source = null;
    try {
      var verified = new HashSet<String>();
      for (var replica : db.replicas(v.id(), v.version())) {
        var node = db.node(replica.nodeId());
        if (!MembershipService.available(node)) continue;
        Path copy = null;
        try {
          copy = transport.get(node, v);
          verified.add(node.id());
          db.replica(
            WriteCoordinator.replica(v, node.id(), replica.hintTarget())
          );
          if (source == null) {
            source = copy;
            copy = null;
          }
        } catch (NodeTransport.ReplicaCorruptException e) {
          db.replica(
            new Replica(
              v.id(),
              v.version(),
              node.id(),
              "CORRUPT",
              replica.hintTarget(),
              java.time.Instant.now().toString()
            )
          );
          if (!replica.state().equals("CORRUPT")) events.emit(
            "CORRUPTION_DETECTED",
            "ERROR",
            "integrity",
            node.id(),
            v.id(),
            "SHA-256 mismatch; replica excluded from reads",
            0
          );
        } catch (Exception e) {
          db.replica(
            new Replica(
              v.id(),
              v.version(),
              node.id(),
              "MISSING",
              replica.hintTarget(),
              null
            )
          );
        } finally {
          FileIntegrity.delete(copy);
        }
      }
      if (source == null) {
        events.emit(
          "REPAIR_BLOCKED",
          "WARN",
          "repair",
          null,
          v.id(),
          "No verified source for version " +
            v.version() +
            "; no replica overwritten",
          0
        );
        return false;
      }
      var owners = members.ring().owners(v.id(), db.policy().n());
      for (String owner : owners) {
        if (verified.contains(owner)) {
          db.replica(WriteCoordinator.replica(v, owner, null));
          continue;
        }
        var node = db.node(owner);
        if (!MembershipService.available(node)) continue;
        try {
          transport.put(node, v, source);
          Path check = transport.get(node, v);
          FileIntegrity.delete(check);
          db.replica(WriteCoordinator.replica(v, owner, null));
          verified.add(owner);
          events.emit(
            "REPLICA_REPAIRED",
            "INFO",
            "repair",
            owner,
            v.id(),
            "Verified replica v" + v.version() + " restored to owner " + owner,
            v.size()
          );
        } catch (Exception e) {
          events.emit(
            "REPAIR_RETRY",
            "WARN",
            "repair",
            owner,
            v.id(),
            "Repair deferred: " + e.getMessage(),
            0
          );
        }
      }
      boolean complete =
        owners.size() == db.policy().n() && verified.containsAll(owners);
      // Only discard surplus and hinted copies once every new owner has verified bytes.
      if (complete) for (var old : db.replicas(v.id(), v.version()))
        if (!owners.contains(old.nodeId())) {
          try {
            transport.delete(db.node(old.nodeId()), v);
            db.dropReplica(old);
            events.emit(
              old.hintTarget() != null ? "HINT_REPLAYED" : "REPLICA_MIGRATED",
              "INFO",
              "rebalance",
              old.nodeId(),
              v.id(),
              old.hintTarget() != null
                ? "Hint delivered to " +
                    old.hintTarget() +
                    "; fallback copy released"
                : "All new owners verified; previous copy released",
              v.size()
            );
          } catch (Exception e) {
            /* Retain metadata and copy for a later cleanup attempt. */
          }
        }
      return complete;
    } finally {
      FileIntegrity.delete(source);
      mutex.unlock();
    }
  }
}
