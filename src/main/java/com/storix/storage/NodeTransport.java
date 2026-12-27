package com.storix.storage;

import com.storix.api.StorageException;
import com.storix.domain.Models.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
@Profile("!node")
public class NodeTransport {

  private final HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(2))
    .build();
  private final String token;
  private final ObjectMapper json;

  public NodeTransport(
    @Value("${storix.cluster-token}") String token,
    ObjectMapper json
  ) {
    this.token = token;
    this.json = json;
  }

  private HttpRequest.Builder request(Node node, String path) {
    return HttpRequest.newBuilder(
      URI.create(node.endpoint() + "/internal" + path)
    )
      .timeout(Duration.ofSeconds(30))
      .header("X-Cluster-Token", token);
  }

  @SuppressWarnings("unchecked")
  public Map<String, Object> health(Node n) throws Exception {
    var res = http.send(
      request(n, "/health").timeout(Duration.ofSeconds(2)).GET().build(),
      HttpResponse.BodyHandlers.ofString()
    );
    check(res.statusCode());
    return json.readValue(res.body(), Map.class);
  }

  public void mode(Node n, String mode) throws Exception {
    var res = http.send(
      request(n, "/admin/mode")
        .header("Content-Type", "application/json")
        .POST(
          HttpRequest.BodyPublishers.ofString("{\"mode\":\"" + mode + "\"}")
        )
        .build(),
      HttpResponse.BodyHandlers.discarding()
    );
    check(res.statusCode());
  }

  public void put(Node n, ObjectVersion v, Path file) throws Exception {
    var res = http.send(
      request(n, "/replicas/" + v.id() + "/" + v.version())
        .header("X-Checksum", v.checksum())
        .PUT(HttpRequest.BodyPublishers.ofFile(file))
        .build(),
      HttpResponse.BodyHandlers.discarding()
    );
    check(res.statusCode());
  }

  public Path get(Node n, ObjectVersion v) throws Exception {
    Path file = Files.createTempFile("storix-read-", ".tmp");
    try {
      var res = http.send(
        request(n, "/replicas/" + v.id() + "/" + v.version())
          .GET()
          .build(),
        HttpResponse.BodyHandlers.ofFile(file)
      );
      check(res.statusCode());
      if (
        !FileIntegrity.checksum(file).equals(v.checksum())
      ) throw new ReplicaCorruptException();
      return file;
    } catch (Exception e) {
      FileIntegrity.delete(file);
      throw e;
    }
  }

  public void delete(Node n, ObjectVersion v) throws Exception {
    check(
      http
        .send(
          request(n, "/replicas/" + v.id() + "/" + v.version())
            .DELETE()
            .build(),
          HttpResponse.BodyHandlers.discarding()
        )
        .statusCode()
    );
  }

  public void corrupt(Node n, ObjectVersion v) throws Exception {
    check(
      http
        .send(
          request(n, "/replicas/" + v.id() + "/" + v.version() + "/corrupt")
            .POST(HttpRequest.BodyPublishers.noBody())
            .build(),
          HttpResponse.BodyHandlers.discarding()
        )
        .statusCode()
    );
  }

  private void check(int code) {
    if (code == 422) throw new ReplicaCorruptException();
    if (code < 200 || code >= 300) throw StorageException.unavailable(
      "Storage node returned HTTP " + code
    );
  }

  public static class ReplicaCorruptException extends RuntimeException {

    public ReplicaCorruptException() {
      super("Replica checksum mismatch");
    }
  }
}
