package com.storix.node;

import com.storix.storage.FileIntegrity;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Files;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
@Profile("node")
@RequestMapping("/internal")
public class NodeController {

  private final NodeDiskStore disk;

  public NodeController(NodeDiskStore disk) {
    this.disk = disk;
  }

  @GetMapping("/health")
  Map<String, Object> health() throws Exception {
    return disk.health();
  }

  @PostMapping("/admin/mode")
  Map<String, String> mode(
    @RequestBody Map<String, String> body
  ) throws Exception {
    disk.mode(body.getOrDefault("mode", ""));
    return Map.of("mode", body.get("mode"));
  }

  @PutMapping("/replicas/{id}/{version}")
  ResponseEntity<Void> put(
    @PathVariable String id,
    @PathVariable long version,
    @RequestHeader("X-Checksum") String checksum,
    HttpServletRequest request
  ) throws Exception {
    disk.put(id, version, checksum, request.getInputStream());
    return ResponseEntity.status(201).build();
  }

  @GetMapping("/replicas/{id}/{version}")
  ResponseEntity<StreamingResponseBody> get(
    @PathVariable String id,
    @PathVariable long version
  ) throws Exception {
    var file = disk.get(id, version);
    long size = Files.size(file);
    return ResponseEntity.ok()
      .contentLength(size)
      .body(out -> {
        try {
          Files.copy(file, out);
        } finally {
          FileIntegrity.delete(file);
        }
      });
  }

  @DeleteMapping("/replicas/{id}/{version}")
  ResponseEntity<Void> delete(
    @PathVariable String id,
    @PathVariable long version
  ) throws Exception {
    disk.delete(id, version);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/replicas/{id}/{version}/corrupt")
  Map<String, String> corrupt(
    @PathVariable String id,
    @PathVariable long version
  ) throws Exception {
    disk.corrupt(id, version);
    return Map.of("result", "corrupted");
  }
}
