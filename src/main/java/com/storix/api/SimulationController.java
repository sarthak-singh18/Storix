package com.storix.api;

import com.storix.api.StorageException;
import com.storix.cluster.*;
import com.storix.domain.Models.*;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import com.storix.replication.MaintenanceService;
import com.storix.storage.NodeTransport;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!node")
@RequestMapping("/api/v1/admin/simulations")
public class SimulationController {

  private final MetadataStore db;
  private final MembershipService members;
  private final NodeTransport transport;
  private final EventService events;
  private final MaintenanceService maintenance;
  private final ClusterMutex mutex;

  public SimulationController(
    MetadataStore db,
    MembershipService members,
    NodeTransport transport,
    EventService events,
    MaintenanceService maintenance,
    ClusterMutex mutex
  ) {
    this.db = db;
    this.members = members;
    this.transport = transport;
    this.events = events;
    this.maintenance = maintenance;
    this.mutex = mutex;
  }

  public record NodeRequest(@NotBlank String nodeId) {}

  public record CorruptionRequest(
    @NotBlank String nodeId,
    @NotBlank String objectId
  ) {}

  @PostMapping("/node-failure")
  Map<String, String> stop(@Valid @RequestBody NodeRequest request) {
    members.mode(request.nodeId(), "STOPPED");
    return Map.of("result", "Node data plane stopped");
  }

  @PostMapping("/partition")
  Map<String, String> partition(@Valid @RequestBody NodeRequest request) {
    members.mode(request.nodeId(), "ISOLATED");
    return Map.of("result", "Node isolated from control-plane data transport");
  }

  @PostMapping("/corruption")
  Map<String, String> corrupt(@Valid @RequestBody CorruptionRequest request) {
    mutex.lock();
    try {
      var v = db.object(request.objectId());
      if (v.deleted()) throw StorageException.badRequest(
        "Cannot corrupt a deleted object"
      );
      if (
        db
          .replicas(v.id(), v.version())
          .stream()
          .noneMatch(r -> r.nodeId().equals(request.nodeId()))
      ) throw StorageException.badRequest("Select a node holding this object");
      try {
        transport.corrupt(db.node(request.nodeId()), v);
      } catch (Exception e) {
        throw StorageException.unavailable(
          "Corruption simulation failed: " + e.getMessage()
        );
      }
      // Leave the replica unverified until a real read or scrub discovers the mismatch.
      events.emit(
        "CORRUPTION_INJECTED",
        "WARN",
        "laboratory",
        request.nodeId(),
        v.id(),
        "Replica byte altered on disk; run scrub or read to detect it",
        0
      );
      return Map.of("result", "Replica changed on disk");
    } finally {
      mutex.unlock();
    }
  }

  @PostMapping("/recover")
  Map<String, Object> recover(
    @RequestBody(required = false) NodeRequest request
  ) {
    if (request != null && request.nodeId() != null) members.mode(
      request.nodeId(),
      "ONLINE"
    );
    else for (var node : db.nodes())
      try {
        members.mode(node.id(), "ONLINE");
      } catch (StorageException ignored) {}
    members.heartbeat();
    return maintenance.run(true);
  }
}
