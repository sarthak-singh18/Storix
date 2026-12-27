package com.storix.api;

import com.storix.cluster.*;
import com.storix.domain.Models.*;
import com.storix.metadata.MetadataStore;
import com.storix.replication.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!node")
@RequestMapping("/api/v1")
public class ClusterController {

  private final MetadataStore db;
  private final MembershipService members;
  private final ClusterOverview overview;
  private final MaintenanceService maintenance;
  private final ReplicaCatalog catalog;

  public ClusterController(
    MetadataStore db,
    MembershipService members,
    ClusterOverview overview,
    MaintenanceService maintenance,
    ReplicaCatalog catalog
  ) {
    this.db = db;
    this.members = members;
    this.overview = overview;
    this.maintenance = maintenance;
    this.catalog = catalog;
  }

  public record NodeRegistration(
    @NotBlank @Size(max = 64) String id,
    @NotBlank @Size(max = 512) String endpoint
  ) {}

  @GetMapping("/cluster/overview")
  Map<String, Object> overview() {
    return overview.overview();
  }

  @GetMapping("/cluster/health")
  Map<String, Object> health() {
    var o = overview.overview();
    return Map.of(
      "status",
      o.get("status"),
      "activeNodes",
      o.get("activeNodes"),
      "totalNodes",
      o.get("totalNodes")
    );
  }

  @GetMapping("/cluster/ring")
  Map<String, Object> ring(@RequestParam(defaultValue = "") String key) {
    return Map.of(
      "virtualNodesPerNode",
      ConsistentHashRing.VIRTUAL_NODES,
      "positions",
      members.ring().positions(),
      "keyHash",
      Long.toUnsignedString(ConsistentHashRing.hash(key)),
      "owners",
      key.isEmpty() ? List.of() : members.ring().owners(key, db.policy().n())
    );
  }

  @GetMapping("/cluster/config")
  Policy policy() {
    return db.policy();
  }

  @PutMapping("/cluster/config")
  Policy policy(@RequestBody Policy policy) {
    members.configure(policy);
    return db.policy();
  }

  @GetMapping("/nodes")
  List<Node> nodes() {
    return db.nodes();
  }

  @GetMapping("/nodes/{id}")
  Node node(@PathVariable String id) {
    return db.node(id);
  }

  @PostMapping("/nodes")
  ResponseEntity<Node> register(@Valid @RequestBody NodeRegistration req) {
    members.register(req.id(), req.endpoint());
    members.heartbeat();
    return ResponseEntity.status(201).body(db.node(req.id()));
  }

  @DeleteMapping("/nodes/{id}")
  ResponseEntity<Void> remove(@PathVariable String id) {
    maintenance.removeNode(id);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/nodes/{id}/stop")
  Node stop(@PathVariable String id) {
    members.mode(id, "STOPPED");
    return db.node(id);
  }

  @PostMapping("/nodes/{id}/start")
  Node start(@PathVariable String id) {
    members.mode(id, "ONLINE");
    return db.node(id);
  }

  @GetMapping("/replication/status")
  Map<String, Object> replication() {
    return Map.of(
      "policy",
      db.policy(),
      "objects",
      catalog.list(),
      "maintenance",
      maintenance.status()
    );
  }

  @GetMapping("/replication/{objectId}")
  ObjectView replication(@PathVariable String objectId) {
    return catalog.view(db.object(objectId));
  }

  @PostMapping("/replication/repair")
  Map<String, Object> repair() {
    return maintenance.run(false);
  }

  @PostMapping("/integrity/scrub")
  Map<String, Object> scrub() {
    return maintenance.run(true);
  }

  @GetMapping("/integrity/status")
  Map<String, Object> integrity() {
    return maintenance.status();
  }

  @GetMapping("/integrity/events")
  List<Event> integrityEvents() {
    return db
      .events(1000)
      .stream()
      .filter(e ->
        Set.of("integrity", "repair", "handoff", "rebalance").contains(
          e.component()
        )
      )
      .toList();
  }
}
