package com.storix.replication;

import com.storix.api.StorageException;
import com.storix.cluster.*;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
@Profile("!node")
public class MaintenanceService {

  private final MetadataStore db;
  private final RepairEngine repair;
  private final EventService events;
  private final ClusterMutex mutex;
  private final AtomicBoolean running = new AtomicBoolean();
  private volatile String lastRun = "";
  private volatile int total = 0,
    processed = 0,
    repaired = 0;

  public MaintenanceService(
    MetadataStore db,
    RepairEngine repair,
    EventService events,
    ClusterMutex mutex
  ) {
    this.db = db;
    this.repair = repair;
    this.events = events;
    this.mutex = mutex;
  }

  @Scheduled(
    fixedDelayString = "${storix.maintenance-delay}",
    initialDelay = 15000
  )
  public void background() {
    run(false);
  }

  @Scheduled(fixedDelayString = "${storix.scrub-delay}", initialDelay = 60000)
  public void scheduledScrub() {
    run(true);
  }

  public Map<String, Object> run(boolean scrub) {
    if (!running.compareAndSet(false, true)) return status();
    try {
      var versions = db.allVersions();
      total = versions.size();
      processed = 0;
      repaired = 0;
      if (scrub) events.emit(
        "SCRUB_STARTED",
        "INFO",
        "integrity",
        null,
        null,
        "Verifying all retained object versions and hinted copies",
        0
      );
      for (var v : versions) {
        if (repair.reconcile(v)) repaired++;
        processed++;
      }
      lastRun = Instant.now().toString();
      if (scrub) events.emit(
        "SCRUB_COMPLETED",
        "INFO",
        "integrity",
        null,
        null,
        "Verified " + processed + " versions; " + repaired + " fully placed",
        0
      );
    } finally {
      running.set(false);
    }
    return status();
  }

  public Map<String, Object> status() {
    return Map.of(
      "running",
      running.get(),
      "lastRun",
      lastRun,
      "total",
      total,
      "processed",
      processed,
      "fullyReplicated",
      repaired,
      "corruptionEvents",
      db.eventCount("CORRUPTION_DETECTED"),
      "repairEvents",
      db.eventCount("REPLICA_REPAIRED")
    );
  }

  public void removeNode(String id) {
    mutex.lock();
    try {
      db.node(id);
      if (
        db.nodes().size() - 1 < db.policy().n()
      ) throw StorageException.badRequest(
        "Add a replacement node or lower N before removing this member"
      );
      db.remove(id);
      try {
        for (var v : db.allVersions())
          if (!repair.reconcile(v)) throw StorageException.unavailable(
            "Removal deferred: all replacement replicas must be verified first"
          );
      } catch (Exception e) {
        db.restoreMember(id);
        throw e;
      }
      events.emit(
        "NODE_REMOVED",
        "INFO",
        "rebalance",
        id,
        null,
        "Member removed after all versions migrated to verified owners",
        0
      );
    } finally {
      mutex.unlock();
    }
  }
}
