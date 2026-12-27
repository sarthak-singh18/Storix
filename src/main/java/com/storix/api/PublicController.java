package com.storix.api;

import com.storix.metadata.MetadataStore;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!node")
public class PublicController {

  private final MetadataStore db;

  public PublicController(MetadataStore db) {
    this.db = db;
  }

  @GetMapping("/api/v1/public/topology")
  Map<String, Object> topology() {
    return Map.of(
      "nodes",
      db
        .nodes()
        .stream()
        .map(n -> Map.of("id", n.id(), "state", n.state()))
        .toList(),
      "policy",
      db.policy(),
      "objects",
      db.objects(false).size(),
      "virtualNodes",
      64
    );
  }
}
