package com.storix;

import com.storix.api.StorageException;
import com.storix.node.NodeDiskStore;
import com.storix.storage.FileIntegrity;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.file.*;
import java.util.concurrent.Executors;
import tools.jackson.databind.json.JsonMapper;

/** Real loopback HTTP and the production disk engine, with independently controlled node state. */
final class NodeHttpHarness implements AutoCloseable {

  final HttpServer server;
  final NodeDiskStore disk;
  final String id;
  final Path root;

  NodeHttpHarness(String id) throws Exception {
    this.id = id;
    root = Files.createTempDirectory("storix-test-" + id);
    disk = new NodeDiskStore(root.toString(), 100_000_000, id);
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
    var json = JsonMapper.builder().build();
    server.createContext("/internal", exchange -> {
      try {
        if (
          !"test-cluster-token".equals(
            exchange.getRequestHeaders().getFirst("X-Cluster-Token")
          )
        ) {
          exchange.sendResponseHeaders(401, -1);
          return;
        }
        String path = exchange.getRequestURI().getPath(),
          method = exchange.getRequestMethod();
        byte[] response = new byte[0];
        int code = 200;
        if (path.equals("/internal/health")) response = json.writeValueAsBytes(
          disk.health()
        );
        else if (path.equals("/internal/admin/mode")) {
          var tree = json.readTree(exchange.getRequestBody());
          disk.mode(tree.get("mode").asString());
        } else {
          var parts = path.split("/");
          String objectId = parts[3];
          long version = Long.parseLong(parts[4]);
          if (path.endsWith("/corrupt")) disk.corrupt(objectId, version);
          else if (method.equals("PUT")) {
            disk.put(
              objectId,
              version,
              exchange.getRequestHeaders().getFirst("X-Checksum"),
              exchange.getRequestBody()
            );
            code = 201;
          } else if (method.equals("DELETE")) {
            disk.delete(objectId, version);
            code = 204;
          } else {
            Path file = disk.get(objectId, version);
            try {
              response = Files.readAllBytes(file);
            } finally {
              FileIntegrity.delete(file);
            }
          }
        }
        if (response.length == 0) exchange.sendResponseHeaders(code, -1);
        else {
          exchange.sendResponseHeaders(code, response.length);
          exchange.getResponseBody().write(response);
        }
      } catch (StorageException e) {
        exchange.sendResponseHeaders(e.status().value(), -1);
      } catch (Exception e) {
        exchange.sendResponseHeaders(500, -1);
      } finally {
        exchange.close();
      }
    });
    server.start();
  }

  String endpoint() {
    return "http://127.0.0.1:" + server.getAddress().getPort();
  }

  public void close() {
    server.stop(0);
  }
}
