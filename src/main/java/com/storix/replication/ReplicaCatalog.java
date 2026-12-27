package com.storix.replication;

import com.storix.cluster.MembershipService;
import com.storix.domain.Models.*;
import com.storix.metadata.MetadataStore;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class ReplicaCatalog {

  private final MetadataStore db;
  private final MembershipService membership;

  public ReplicaCatalog(MetadataStore db, MembershipService membership) {
    this.db = db;
    this.membership = membership;
  }

  public ObjectView view(ObjectVersion v) {
    var copies = db.replicas(v.id(), v.version());
    int healthy = (int) copies
      .stream()
      .filter(
        r ->
          r.state().equals("VERIFIED") &&
          MembershipService.available(db.node(r.nodeId()))
      )
      .count();
    var owners = membership.ring().owners(v.id(), db.policy().n());
    boolean hints = copies.stream().anyMatch(r -> r.hintTarget() != null);
    String health = v.deleted()
      ? "DELETED"
      : healthy < db.policy().r()
        ? "UNAVAILABLE"
        : healthy < db.policy().n()
          ? "DEGRADED"
          : hints
            ? "HINTED"
            : "HEALTHY";
    return new ObjectView(v, copies, owners, health, healthy);
  }

  public List<ObjectView> list() {
    return db.objects(false).stream().map(this::view).toList();
  }
}
