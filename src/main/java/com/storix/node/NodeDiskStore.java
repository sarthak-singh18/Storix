package com.storix.node;

import com.storix.api.StorageException;
import com.storix.storage.FileIntegrity;
import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

@Service
@Profile("node")
public class NodeDiskStore {

  private final Path root;
  private final long capacity;
  private final String id;
  private String mode = "ONLINE";

  public NodeDiskStore(
    @Value("${storix.node-dir}") String dir,
    @Value("${storix.node-capacity}") long capacity,
    @Value("${storix.node-id}") String id
  ) throws IOException {
    this.root = Path.of(dir).toAbsolutePath().normalize();
    this.capacity = capacity;
    this.id = id;
    Files.createDirectories(root);
    if (Files.exists(root.resolve("mode"))) mode = Files.readString(
      root.resolve("mode")
    ).trim();
  }

  private Path path(String id, long version) {
    try {
      UUID.fromString(id);
    } catch (Exception e) {
      throw StorageException.badRequest("Invalid object identifier");
    }
    if (version < 1) throw StorageException.badRequest("Invalid version");
    return root.resolve(id).resolve(version + ".blob");
  }

  public synchronized void requireOnline() {
    if (!mode.equals("ONLINE")) throw StorageException.unavailable(
      "Node is " + mode
    );
  }

  public synchronized Map<String, Object> health() throws IOException {
    return Map.of(
      "id",
      id,
      "mode",
      mode,
      "capacity",
      capacity,
      "usedBytes",
      used(),
      "timestamp",
      Instant.now().toString()
    );
  }

  public synchronized void mode(String value) throws IOException {
    if (
      value == null || !Set.of("ONLINE", "STOPPED", "ISOLATED").contains(value)
    ) throw StorageException.badRequest("Unknown simulation mode");
    Files.writeString(root.resolve("mode"), value);
    mode = value;
  }

  public long used() throws IOException {
    try (var paths = Files.walk(root)) {
      return paths
        .filter(p -> p.toString().endsWith(".blob"))
        .mapToLong(p -> {
          try {
            return Files.size(p);
          } catch (IOException e) {
            return 0;
          }
        })
        .sum();
    }
  }

  public synchronized void put(
    String id,
    long version,
    String checksum,
    InputStream in
  ) throws IOException {
    requireOnline();
    if (!checksum.matches("[a-f0-9]{64}")) throw StorageException.badRequest(
      "Invalid checksum"
    );
    Path destination = path(id, version);
    Files.createDirectories(destination.getParent());
    Path temp = Files.createTempFile(root, "incoming-", ".tmp");
    long old = Files.exists(destination) ? Files.size(destination) : 0;
    try {
      FileIntegrity.copyBounded(
        in,
        temp,
        Math.min(268435456L, capacity - used() + old)
      );
      if (
        !FileIntegrity.checksum(temp).equals(checksum)
      ) throw new StorageException(
        org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY,
        "Checksum mismatch; replica rejected"
      );
      try (var channel = FileChannel.open(temp, StandardOpenOption.WRITE)) {
        channel.force(true);
      }
      Files.move(
        temp,
        destination,
        StandardCopyOption.ATOMIC_MOVE,
        StandardCopyOption.REPLACE_EXISTING
      );
      Files.writeString(
        destination.resolveSibling(version + ".sha256"),
        checksum
      );
    } finally {
      FileIntegrity.delete(temp);
    }
  }

  /** A verified snapshot prevents a concurrent corruption simulation from changing streamed bytes. */
  public synchronized Path get(String id, long version) throws IOException {
    requireOnline();
    Path source = path(id, version);
    if (!Files.exists(source)) throw StorageException.notFound(
      "Replica missing"
    );
    Path temp = Files.createTempFile("storix-node-read-", ".tmp");
    try {
      Files.copy(source, temp, StandardCopyOption.REPLACE_EXISTING);
      Path sum = source.resolveSibling(version + ".sha256");
      if (
        !Files.exists(sum) ||
        !FileIntegrity.checksum(temp).equals(Files.readString(sum))
      ) throw new StorageException(
        org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY,
        "Replica checksum mismatch"
      );
      return temp;
    } catch (Exception e) {
      FileIntegrity.delete(temp);
      throw e;
    }
  }

  public synchronized void delete(String id, long version) throws IOException {
    requireOnline();
    var p = path(id, version);
    Files.deleteIfExists(p);
    Files.deleteIfExists(p.resolveSibling(version + ".sha256"));
  }

  public synchronized void corrupt(String id, long version) throws IOException {
    requireOnline();
    Path p = path(id, version);
    if (!Files.exists(p)) throw StorageException.notFound("Replica missing");
    try (var file = new RandomAccessFile(p.toFile(), "rw")) {
      int b = file.read();
      file.seek(0);
      file.write(b == -1 ? 1 : b ^ 0xff);
      file.getFD().sync();
    }
  }
}
