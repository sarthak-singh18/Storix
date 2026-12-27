package com.storix.cluster;

import com.storix.domain.Models.*;
import com.storix.metadata.MetadataStore;
import com.storix.replication.ReplicaCatalog;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class ClusterOverview {

  private final MetadataStore db;
  private final ReplicaCatalog catalog;
  private final Instant started = Instant.now();

  public ClusterOverview(MetadataStore db, ReplicaCatalog catalog) {
    this.db = db;
    this.catalog = catalog;
  }

  public Map<String, Object> overview() {
    var nodes = db.nodes();
    var objects = catalog.list();
    var policy = db.policy();
    long active = nodes.stream().filter(MembershipService::available).count();
    long capacity = nodes.stream().mapToLong(Node::capacity).sum(),
      used = nodes.stream().mapToLong(Node::usedBytes).sum();
    long healthy = objects
      .stream()
      .filter(v -> v.health().equals("HEALTHY"))
      .count();
    var result = new LinkedHashMap<String, Object>();
    result.put("clusterId", "storix-local");
    result.put("serverTime", Instant.now().toString());
    result.put(
      "uptimeSeconds",
      Duration.between(started, Instant.now()).toSeconds()
    );
    result.put(
      "status",
      active < Math.max(policy.w(), policy.r())
        ? "UNAVAILABLE"
        : active < nodes.size()
          ? "DEGRADED"
          : "HEALTHY"
    );
    result.put("capacity", capacity);
    result.put("usedBytes", used);
    result.put(
      "availableBytes",
      nodes
        .stream()
        .filter(MembershipService::available)
        .mapToLong(node -> Math.max(0, node.capacity() - node.usedBytes()))
        .sum()
    );
    result.put(
      "logicalBytes",
      objects
        .stream()
        .mapToLong(o -> o.metadata().size())
        .sum()
    );
    result.put("totalObjects", objects.size());
    result.put("activeNodes", active);
    result.put("offlineNodes", nodes.size() - active);
    result.put("totalNodes", nodes.size());
    result.put(
      "replicationHealth",
      objects.isEmpty() ? 100 : Math.round((100.0 * healthy) / objects.size())
    );
    result.put("policy", policy);
    result.put("nodes", nodes);
    result.put("events", db.events(30));
    result.put("activity", activity());
    result.put("uploads", db.eventCount("UPLOAD"));
    result.put("downloads", db.eventCount("DOWNLOAD"));
    result.put("repairs", db.eventCount("REPLICA_REPAIRED"));
    result.put(
      "pendingHints",
      objects
        .stream()
        .flatMap(o -> o.replicas().stream())
        .filter(r -> r.hintTarget() != null)
        .count()
    );
    return result;
  }

  private List<Map<String, Object>> activity() {
    var events = db.events(2000);
    var now = Instant.now().truncatedTo(ChronoUnit.HOURS);
    var buckets = new ArrayList<Map<String, Object>>();
    for (int i = 23; i >= 0; i--) {
      Instant start = now.minus(i, ChronoUnit.HOURS),
        end = start.plus(1, ChronoUnit.HOURS);
      long upload = 0,
        download = 0,
        writes = 0,
        reads = 0;
      for (var e : events) {
        var time = Instant.parse(e.timestamp());
        if (time.isBefore(start) || !time.isBefore(end)) continue;
        if (e.type().equals("UPLOAD")) {
          upload += e.bytes();
          writes++;
        }
        if (e.type().equals("DOWNLOAD")) {
          download += e.bytes();
          reads++;
        }
      }
      buckets.add(
        Map.of(
          "timestamp",
          start.toString(),
          "uploads",
          upload,
          "downloads",
          download,
          "writes",
          writes,
          "reads",
          reads
        )
      );
    }
    return buckets;
  }
}
