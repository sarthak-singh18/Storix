package com.storix.domain;

import java.util.List;

public final class Models {

  private Models() {}

  public record Node(
    String id,
    String endpoint,
    String state,
    String heartbeat,
    long latency,
    long capacity,
    long usedBytes,
    int failures,
    boolean removed
  ) {}

  public record Policy(int n, int w, int r) {}

  public record ObjectVersion(
    String id,
    long version,
    String name,
    String contentType,
    long size,
    String checksum,
    String createdAt,
    boolean deleted
  ) {}

  public record Replica(
    String objectId,
    long version,
    String nodeId,
    String state,
    String hintTarget,
    String verifiedAt
  ) {}

  public record Event(
    String id,
    String timestamp,
    String severity,
    String component,
    String nodeId,
    String objectId,
    String type,
    String description,
    long bytes
  ) {}

  public record ObjectView(
    ObjectVersion metadata,
    List<Replica> replicas,
    List<String> owners,
    String health,
    int healthyReplicas
  ) {}
}
