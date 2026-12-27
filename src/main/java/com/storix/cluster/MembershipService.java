package com.storix.cluster;

import com.storix.api.StorageException;
import com.storix.domain.Models.*;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import com.storix.storage.NodeTransport;
import jakarta.annotation.PostConstruct;
import java.net.URI;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class MembershipService {

  private final MetadataStore db;
  private final NodeTransport transport;
  private final EventService events;
  private final ClusterMutex mutex;
  private final String seeds;
  private final Set<String> allowedHosts;

  public MembershipService(
    MetadataStore db,
    NodeTransport transport,
    EventService events,
    ClusterMutex mutex,
    @Value("${storix.nodes}") String seeds,
    @Value("${storix.allowed-node-hosts}") String hosts
  ) {
    this.db = db;
    this.transport = transport;
    this.events = events;
    this.mutex = mutex;
    this.seeds = seeds;
    this.allowedHosts = Set.of(hosts.split(","));
  }

  @PostConstruct
  public void initialize() {
    db.policy();
    if (
      db.nodes().isEmpty() && !seeds.isBlank()
    ) for (String seed : seeds.split(",")) {
      var split = seed.split("=", 2);
      register(split[0], split[1]);
    }
  }

  public void register(String id, String endpoint) {
    mutex.lock();
    try {
      if (
        !id.matches("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
      ) throw StorageException.badRequest("Invalid node ID");
      URI uri = URI.create(endpoint);
      if (
        !("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) ||
        uri.getHost() == null ||
        !allowedHosts.contains(uri.getHost()) ||
        uri.getUserInfo() != null ||
        uri.getQuery() != null ||
        uri.getFragment() != null ||
        !(uri.getPath().isEmpty() || uri.getPath().equals("/"))
      ) throw StorageException.badRequest(
        "Node endpoint must use an allowed host and no path or credentials"
      );
      db.register(id, endpoint.replaceAll("/$", ""));
      events.emit(
        "NODE_JOIN",
        "INFO",
        "membership",
        id,
        null,
        "Node registered on the placement ring",
        0
      );
    } finally {
      mutex.unlock();
    }
  }

  public static boolean available(Node node) {
    return Set.of("HEALTHY", "RECOVERING").contains(node.state());
  }

  public ConsistentHashRing ring() {
    return new ConsistentHashRing(db.nodes());
  }

  @Scheduled(
    fixedDelayString = "${storix.heartbeat-delay}",
    initialDelay = 1000
  )
  public synchronized void heartbeat() {
    for (Node node : db.nodes()) {
      long start = System.nanoTime();
      String state;
      String beat = node.heartbeat();
      long cap = node.capacity(),
        used = node.usedBytes();
      int failures = 0;
      try {
        var health = transport.health(node);
        if (
          !node.id().equals(health.get("id"))
        ) throw new IllegalStateException("Node identity mismatch");
        cap = ((Number) health.get("capacity")).longValue();
        used = ((Number) health.get("usedBytes")).longValue();
        beat = Instant.now().toString();
        state = switch (health.get("mode").toString()) {
          case "STOPPED" -> "OFFLINE";
          case "ISOLATED" -> "DEGRADED";
          default -> available(node) ? "HEALTHY" : "RECOVERING";
        };
      } catch (Exception e) {
        failures = node.failures() + 1;
        state = failures >= 3 ? "OFFLINE" : "SUSPECT";
      }
      db.health(
        node.id(),
        state,
        beat,
        (System.nanoTime() - start) / 1_000_000,
        cap,
        used,
        failures
      );
      if (!state.equals(node.state())) events.emit(
        "NODE_" + state,
        Set.of("OFFLINE", "SUSPECT", "DEGRADED").contains(state)
          ? "WARN"
          : "INFO",
        "membership",
        node.id(),
        null,
        "Node transitioned from " + node.state() + " to " + state,
        0
      );
    }
  }

  public void mode(String id, String mode) {
    mutex.lock();
    try {
      Node n = db.node(id);
      try {
        transport.mode(n, mode);
      } catch (Exception e) {
        throw StorageException.unavailable(
          "Cannot reach node control endpoint: " + e.getMessage()
        );
      }
      String state = switch (mode) {
        case "STOPPED" -> "OFFLINE";
        case "ISOLATED" -> "DEGRADED";
        default -> "RECOVERING";
      };
      db.health(
        id,
        state,
        Instant.now().toString(),
        n.latency(),
        n.capacity(),
        n.usedBytes(),
        0
      );
      events.emit(
        "SIMULATION_" + mode,
        "WARN",
        "laboratory",
        id,
        null,
        "Data transport set to " + mode + "; process remains running",
        0
      );
    } finally {
      mutex.unlock();
    }
  }

  public void configure(Policy p) {
    mutex.lock();
    try {
      if (
        p.n() < 1 ||
        p.n() > db.nodes().size() ||
        p.w() < 1 ||
        p.r() < 1 ||
        p.w() > p.n() ||
        p.r() > p.n()
      ) throw StorageException.badRequest(
        "Require 1 <= W,R <= N <= registered nodes"
      );
      if (p.w() + p.r() <= p.n()) throw StorageException.badRequest(
        "Require W + R > N for overlapping quorums"
      );
      db.policy(p);
      events.emit(
        "CONFIG_UPDATED",
        "INFO",
        "configuration",
        null,
        null,
        "Replication policy N=" + p.n() + ", W=" + p.w() + ", R=" + p.r(),
        0
      );
    } finally {
      mutex.unlock();
    }
  }
}
