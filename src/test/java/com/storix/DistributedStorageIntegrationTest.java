package com.storix;

import static org.assertj.core.api.Assertions.*;

import com.storix.api.StorageException;
import com.storix.cluster.*;
import com.storix.domain.Models.*;
import com.storix.metadata.MetadataStore;
import com.storix.replication.*;
import com.storix.storage.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
  webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
  properties = {
    "spring.datasource.url=jdbc:h2:mem:distributed;MODE=PostgreSQL",
    "storix.cluster-token=test-cluster-token",
    "storix.scheduling=false",
  }
)
class DistributedStorageIntegrationTest {

  static final List<NodeHttpHarness> servers = new ArrayList<>();

  static {
    try {
      for (int i = 1; i <= 4; i++) servers.add(
        new NodeHttpHarness("test-0" + i)
      );
    } catch (Exception e) {
      throw new ExceptionInInitializerError(e);
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry r) {
    r.add("storix.nodes", () ->
      String.join(
        ",",
        servers
          .stream()
          .map(s -> s.id + "=" + s.endpoint())
          .toList()
      )
    );
  }

  @Autowired
  WriteCoordinator writes;

  @Autowired
  ReadCoordinator reads;

  @Autowired
  MetadataStore db;

  @Autowired
  MembershipService members;

  @Autowired
  MaintenanceService maintenance;

  @Autowired
  NodeTransport transport;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  ObjectMapper json;

  @LocalServerPort
  int port;

  @BeforeEach
  void reset() throws Exception {
    for (String table : List.of(
      "replicas",
      "object_versions",
      "objects",
      "cluster_events",
      "cluster_nodes"
    ))
      jdbc.update("DELETE FROM " + table);
    for (var server : servers) {
      server.disk.mode("ONLINE");
      db.register(server.id, server.endpoint());
    }
    db.policy(new Policy(3, 2, 2));
    members.heartbeat();
    members.heartbeat();
  }

  @AfterAll
  static void close() {
    servers.forEach(NodeHttpHarness::close);
  }

  Path data(String value) throws Exception {
    Path p = Files.createTempFile("storix-test-object-", ".tmp");
    Files.writeString(p, value);
    return p;
  }

  ObjectView put(String value) throws Exception {
    Path p = data(value);
    try {
      return writes.write(null, null, "test.txt", "text/plain", p, false);
    } finally {
      FileIntegrity.delete(p);
    }
  }

  void assertRead(String id, String value) {
    var read = reads.read(id, null);
    try {
      assertThat(Files.readString(read.file())).isEqualTo(value);
    } catch (Exception e) {
      throw new AssertionError(e);
    } finally {
      FileIntegrity.delete(read.file());
    }
  }

  @Test
  void storesRealReplicasVersionsAndTombstones() throws Exception {
    var first = put("version one");
    assertThat(first.replicas()).hasSize(3);
    for (var r : first.replicas()) {
      var server = servers
        .stream()
        .filter(s -> s.id.equals(r.nodeId()))
        .findFirst()
        .orElseThrow();
      assertThat(
        Files.readString(
          server.root.resolve(first.metadata().id()).resolve("1.blob")
        )
      ).isEqualTo("version one");
    }
    assertRead(first.metadata().id(), "version one");
    Path next = data("version two");
    try {
      assertThatThrownBy(() ->
        writes.write(first.metadata().id(), 9L, "x", "text/plain", next, false)
      )
        .isInstanceOf(StorageException.class)
        .hasMessageContaining("conflict");
      var second = writes.write(
        first.metadata().id(),
        1L,
        "test.txt",
        "text/plain",
        next,
        false
      );
      assertThat(second.metadata().version()).isEqualTo(2);
      assertRead(first.metadata().id(), "version two");
      var historic = reads.read(first.metadata().id(), 1L);
      assertThat(Files.readString(historic.file())).isEqualTo("version one");
      FileIntegrity.delete(historic.file());
      Path tombstone = data("");
      try {
        writes.write(first.metadata().id(), 2L, "", "", tombstone, true);
      } finally {
        FileIntegrity.delete(tombstone);
      }
      assertThat(db.object(first.metadata().id()).deleted()).isTrue();
      assertThat(db.versions(first.metadata().id())).hasSize(3);
      assertThatThrownBy(() ->
        reads.read(first.metadata().id(), null)
      ).hasMessageContaining("tombstone");
      maintenance.run(true);
      assertThat(db.object(first.metadata().id()).deleted()).isTrue();
    } finally {
      FileIntegrity.delete(next);
    }
  }

  @Test
  void nodeFailureUsesDurableHintsAndRecoveryReplaysThem() throws Exception {
    var first = put("original");
    String id = first.metadata().id(),
      failed = first.owners().getFirst();
    members.mode(failed, "STOPPED");
    Path next = data("written while down");
    ObjectView second;
    try {
      second = writes.write(id, 1L, "test.txt", "text/plain", next, false);
    } finally {
      FileIntegrity.delete(next);
    }
    var hints = second
      .replicas()
      .stream()
      .filter(r -> r.hintTarget() != null)
      .toList();
    assertThat(hints).hasSize(1);
    assertThat(hints.getFirst().hintTarget()).isEqualTo(failed);
    assertRead(id, "written while down");
    members.mode(failed, "ONLINE");
    members.heartbeat();
    maintenance.run(true);
    assertThat(db.replicas(id, 2))
      .hasSize(3)
      .allMatch(r -> r.hintTarget() == null && r.state().equals("VERIFIED"));
    assertThat(db.eventCount("HINT_REPLAYED")).isPositive();
    assertRead(id, "written while down");
  }

  @Test
  void rejectsWritesWithoutQuorumAndNeverCommitsPartialMetadata() throws Exception {
    for (int i = 0; i < 3; i++) members.mode(servers.get(i).id, "STOPPED");
    assertThatThrownBy(() -> put("cannot commit")).hasMessageContaining(
      "Write quorum unavailable"
    );
    assertThat(db.objects(true)).isEmpty();
    assertThat(db.eventCount("QUORUM_FAILED")).isEqualTo(1);
  }

  @Test
  void readRepairSkipsCorruptionAndRestoresVerifiedBytes() throws Exception {
    var object = put("checksum protected");
    var v = object.metadata();
    String corrupt = object.owners().getFirst();
    transport.corrupt(db.node(corrupt), v);
    assertRead(v.id(), "checksum protected");
    assertThat(db.eventCount("CORRUPTION_DETECTED")).isPositive();
    assertThat(db.eventCount("REPLICA_REPAIRED")).isPositive();
    Path restored = transport.get(db.node(corrupt), v);
    assertThat(FileIntegrity.checksum(restored)).isEqualTo(v.checksum());
    FileIntegrity.delete(restored);
  }

  @Test
  void insufficientVerifiedReadQuorumFailsEvenWithOneValidCopy() throws Exception {
    var object = put("only one remains");
    members.mode(object.owners().get(0), "STOPPED");
    members.mode(object.owners().get(1), "ISOLATED");
    assertThatThrownBy(() ->
      reads.read(object.metadata().id(), null)
    ).hasMessageContaining("Read quorum unavailable");
    members.mode(object.owners().get(0), "ONLINE");
    members.heartbeat();
    assertRead(object.metadata().id(), "only one remains");
  }

  @Test
  void scrubDetectsDamageAndNodeRemovalRebalancesBeforeReleasingCopies() throws Exception {
    var object = put("migrate me");
    var v = object.metadata();
    transport.corrupt(db.node(object.owners().get(0)), v);
    maintenance.run(true);
    assertThat(db.eventCount("CORRUPTION_DETECTED")).isPositive();
    String removed = object.owners().get(0);
    maintenance.removeNode(removed);
    assertThat(db.nodes()).hasSize(3);
    assertThat(db.replicas(v.id(), 1))
      .hasSize(3)
      .noneMatch(r -> r.nodeId().equals(removed));
    assertRead(v.id(), "migrate me");
    assertThatThrownBy(() ->
      maintenance.removeNode(db.nodes().getFirst().id())
    ).hasMessageContaining("lower N");
  }

  @Test
  void newNodeReceivesOnlyItsRingOwnedReplicas() throws Exception {
    for (int i = 0; i < 8; i++) put("rebalance-" + i);
    try (var joining = new NodeHttpHarness("test-05")) {
      members.register(joining.id, joining.endpoint());
      members.heartbeat();
      maintenance.run(true);
      for (var v : db.objects(false)) {
        var expected = members.ring().owners(v.id(), 3);
        assertThat(
          db.replicas(v.id(), v.version()).stream().map(Replica::nodeId)
        ).containsExactlyInAnyOrderElementsOf(expected);
        assertRead(v.id(), "rebalance-" + (7 - db.objects(false).indexOf(v)));
      }
    }
  }

  @Test
  void policyRejectsUnsafeOrImpossibleQuorums() {
    assertThatThrownBy(() ->
      members.configure(new Policy(5, 3, 3))
    ).hasMessageContaining("registered");
    assertThatThrownBy(() ->
      members.configure(new Policy(3, 1, 1))
    ).hasMessageContaining("W + R");
    members.configure(new Policy(3, 3, 1));
    assertThat(db.policy()).isEqualTo(new Policy(3, 3, 1));
    assertThatThrownBy(() ->
      members.register("invalid-node", "relative-endpoint")
    )
      .isInstanceOf(StorageException.class)
      .hasMessageContaining("allowed host");
  }

  @Test
  void concurrentWritersCannotCommitTheSameExpectedVersion() throws Exception {
    var original = put("initial");
    Path a = data("writer-a"),
      b = data("writer-b");
    try (
      var executor =
        java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()
    ) {
      var futures = new ArrayList<java.util.concurrent.Future<Boolean>>();
      for (Path file : List.of(a, b))
        futures.add(
          executor.submit(() -> {
            try {
              writes.write(
                original.metadata().id(),
                1L,
                "test.txt",
                "text/plain",
                file,
                false
              );
              return true;
            } catch (StorageException error) {
              assertThat(error.status()).isEqualTo(
                org.springframework.http.HttpStatus.CONFLICT
              );
              return false;
            }
          })
        );
      int committed = 0;
      for (var future : futures) if (future.get()) committed++;
      assertThat(committed).isEqualTo(1);
      assertThat(db.object(original.metadata().id()).version()).isEqualTo(2);
      assertThat(db.versions(original.metadata().id())).hasSize(2);
    } finally {
      FileIntegrity.delete(a);
      FileIntegrity.delete(b);
    }
  }

  @Test
  void failedHealthProbesTransitionThroughSuspectToOffline() throws Exception {
    try (var unreachable = new NodeHttpHarness("test-probe")) {
      members.register(unreachable.id, unreachable.endpoint());
      members.heartbeat();
      assertThat(db.node(unreachable.id).state()).isEqualTo("HEALTHY");
      unreachable.server.stop(0);
      members.heartbeat();
      assertThat(db.node(unreachable.id).state()).isEqualTo("SUSPECT");
      members.heartbeat();
      members.heartbeat();
      assertThat(db.node(unreachable.id).state()).isEqualTo("OFFLINE");
      assertThat(db.node(unreachable.id).failures()).isEqualTo(3);
    }
  }

  @Test
  void authenticatedHttpApiEnforcesCsrfRolesAndStreamsEvents() throws Exception {
    var client = HttpClient.newBuilder()
      .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
      .build();
    String base = "http://localhost:" + port + "/api/v1";
    var anonymous = client.send(
      HttpRequest.newBuilder(URI.create(base + "/objects"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(anonymous.statusCode()).isEqualTo(401);
    var session = client.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/session"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    String csrf = json.readTree(session.body()).get("csrfToken").asString();
    var signed = client.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/login"))
        .header("X-CSRF-TOKEN", csrf)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .POST(
          HttpRequest.BodyPublishers.ofString(
            "username=admin&password=storix-local-admin"
          )
        )
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(signed.statusCode()).isEqualTo(200);
    session = client.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/session"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    csrf = json.readTree(session.body()).get("csrfToken").asString();
    var missingCsrf = client.send(
      HttpRequest.newBuilder(URI.create(base + "/integrity/scrub"))
        .POST(HttpRequest.BodyPublishers.noBody())
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(missingCsrf.statusCode()).isEqualTo(403);
    String boundary = "storix-test-boundary";
    String multipart =
      "--" +
      boundary +
      "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"api.txt\"\r\nContent-Type: text/plain\r\n\r\nhello through HTTP\r\n--" +
      boundary +
      "--\r\n";
    var uploaded = client.send(
      HttpRequest.newBuilder(URI.create(base + "/objects"))
        .header("X-CSRF-TOKEN", csrf)
        .header("Content-Type", "multipart/form-data; boundary=" + boundary)
        .POST(HttpRequest.BodyPublishers.ofString(multipart))
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(uploaded.statusCode())
      .withFailMessage(uploaded.body())
      .isEqualTo(201);
    String id = json
      .readTree(uploaded.body())
      .get("metadata")
      .get("id")
      .asString();
    var downloaded = client.send(
      HttpRequest.newBuilder(URI.create(base + "/objects/" + id))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(downloaded.statusCode()).isEqualTo(200);
    assertThat(downloaded.body()).isEqualTo("hello through HTTP");
    assertThat(
      downloaded.headers().firstValue("X-Storix-Checksum")
    ).isPresent();
    var stream = client.send(
      HttpRequest.newBuilder(URI.create(base + "/events/stream"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofInputStream()
    );
    assertThat(stream.statusCode()).isEqualTo(200);
    try (var in = stream.body()) {
      assertThat(new String(in.readNBytes(30))).contains("event:connected");
    }
    // Viewer is authenticated but cannot mutate, even with a valid session and CSRF token.
    var viewer = HttpClient.newBuilder()
      .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
      .build();
    var vs = viewer.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/session"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    String vt = json.readTree(vs.body()).get("csrfToken").asString();
    viewer.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/login"))
        .header("X-CSRF-TOKEN", vt)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .POST(
          HttpRequest.BodyPublishers.ofString(
            "username=viewer&password=storix-local-viewer"
          )
        )
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    vs = viewer.send(
      HttpRequest.newBuilder(URI.create(base + "/auth/session"))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    vt = json.readTree(vs.body()).get("csrfToken").asString();
    var denied = viewer.send(
      HttpRequest.newBuilder(URI.create(base + "/integrity/scrub"))
        .header("X-CSRF-TOKEN", vt)
        .POST(HttpRequest.BodyPublishers.noBody())
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertThat(denied.statusCode()).isEqualTo(403);
  }
}
