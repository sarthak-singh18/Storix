package com.storix.api;

import com.storix.domain.Models.*;
import com.storix.metadata.MetadataStore;
import com.storix.replication.*;
import com.storix.storage.FileIntegrity;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
@Profile("!node")
@RequestMapping("/api/v1/objects")
public class ObjectController {

  private final WriteCoordinator writes;
  private final ReadCoordinator reads;
  private final MetadataStore db;
  private final ReplicaCatalog catalog;
  private final Semaphore uploads = new Semaphore(8);

  public ObjectController(
    WriteCoordinator writes,
    ReadCoordinator reads,
    MetadataStore db,
    ReplicaCatalog catalog
  ) {
    this.writes = writes;
    this.reads = reads;
    this.db = db;
    this.catalog = catalog;
  }

  @GetMapping
  List<ObjectView> list() {
    return catalog.list();
  }

  @PostMapping
  ResponseEntity<ObjectView> upload(
    @RequestParam("file") MultipartFile file
  ) throws Exception {
    return ResponseEntity.status(201).body(store(null, null, file));
  }

  @PutMapping("/{id}")
  ObjectView replace(
    @PathVariable String id,
    @RequestHeader(value = "If-Match", required = false) String expected,
    @RequestParam("file") MultipartFile file
  ) throws Exception {
    return store(id, expected, file);
  }

  private ObjectView store(
    String id,
    String expected,
    MultipartFile file
  ) throws Exception {
    if (!uploads.tryAcquire()) throw StorageException.unavailable(
      "Too many uploads; retry shortly"
    );
    Path temp = null;
    try {
      temp = Files.createTempFile("storix-upload-", ".tmp");
      try (var in = file.getInputStream()) {
        FileIntegrity.copyBounded(in, temp, 268435456);
      }
      String name = Optional.ofNullable(file.getOriginalFilename())
        .orElse("untitled")
        .replace('\\', '/');
      name = name
        .substring(name.lastIndexOf('/') + 1)
        .replaceAll("[\\p{Cntrl}]", "");
      if (
        name.isBlank() || name.length() > 512
      ) throw StorageException.badRequest(
        "Filename must contain 1 to 512 characters"
      );
      String type = Optional.ofNullable(file.getContentType()).orElse(
        "application/octet-stream"
      );
      return writes.write(id, parse(expected), name, type, temp, false);
    } finally {
      FileIntegrity.delete(temp);
      uploads.release();
    }
  }

  private Long parse(String expected) {
    return expected == null
      ? null
      : Long.valueOf(expected.replace("\"", "").trim());
  }

  @GetMapping("/{id}")
  ResponseEntity<StreamingResponseBody> download(
    @PathVariable String id,
    @RequestParam(required = false) Long version
  ) {
    var result = reads.read(id, version);
    var v = result.metadata();
    return ResponseEntity.ok()
      .contentType(MediaType.APPLICATION_OCTET_STREAM)
      .contentLength(v.size())
      .header(
        HttpHeaders.CONTENT_DISPOSITION,
        ContentDisposition.attachment()
          .filename(v.name(), java.nio.charset.StandardCharsets.UTF_8)
          .build()
          .toString()
      )
      .header("X-Storix-Checksum", v.checksum())
      .header("X-Storix-Version", String.valueOf(v.version()))
      .header("X-Storix-Replicas", String.valueOf(result.acknowledgements()))
      .header("X-Storix-Degraded", String.valueOf(result.degraded()))
      .eTag("\"" + v.version() + "\"")
      .body(out -> {
        try {
          Files.copy(result.file(), out);
        } finally {
          FileIntegrity.delete(result.file());
        }
      });
  }

  @GetMapping("/{id}/metadata")
  ObjectView metadata(@PathVariable String id) {
    return catalog.view(db.object(id));
  }

  @GetMapping("/{id}/replicas")
  List<Replica> replicas(@PathVariable String id) {
    var v = db.object(id);
    return db.replicas(id, v.version());
  }

  @GetMapping("/{id}/versions")
  List<ObjectVersion> versions(@PathVariable String id) {
    db.object(id);
    return db.versions(id);
  }

  @DeleteMapping("/{id}")
  ObjectView delete(
    @PathVariable String id,
    @RequestHeader(value = "If-Match", required = false) String expected
  ) throws Exception {
    Path file = Files.createTempFile("storix-tombstone-", ".tmp");
    try {
      return writes.write(id, parse(expected), "", "", file, true);
    } finally {
      FileIntegrity.delete(file);
    }
  }
}
