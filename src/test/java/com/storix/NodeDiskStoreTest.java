package com.storix;

import static org.assertj.core.api.Assertions.*;

import com.storix.api.StorageException;
import com.storix.node.NodeDiskStore;
import com.storix.storage.FileIntegrity;
import java.io.ByteArrayInputStream;
import java.nio.file.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class NodeDiskStoreTest {

  @TempDir
  Path root;

  @Test
  void durableBytesSurviveRestartAndCorruptionIsNeverReturned() throws Exception {
    var store = new NodeDiskStore(root.toString(), 10000, "node-test");
    String id = UUID.randomUUID().toString();
    Path source = root.resolve("source");
    Files.writeString(source, "durable object bytes");
    String sum = FileIntegrity.checksum(source);
    store.put(id, 1, sum, new ByteArrayInputStream(Files.readAllBytes(source)));
    var restarted = new NodeDiskStore(root.toString(), 10000, "node-test");
    Path read = restarted.get(id, 1);
    assertThat(Files.readString(read)).isEqualTo("durable object bytes");
    FileIntegrity.delete(read);
    restarted.corrupt(id, 1);
    assertThatThrownBy(() -> restarted.get(id, 1))
      .isInstanceOf(StorageException.class)
      .hasMessageContaining("checksum");
    restarted.put(
      id,
      1,
      sum,
      new ByteArrayInputStream(Files.readAllBytes(source))
    );
    read = restarted.get(id, 1);
    assertThat(FileIntegrity.checksum(read)).isEqualTo(sum);
    FileIntegrity.delete(read);
  }

  @Test
  void rejectsBadChecksumTraversalAndOverCapacityWrites() throws Exception {
    var store = new NodeDiskStore(root.toString(), 4, "small");
    String id = UUID.randomUUID().toString();
    assertThatThrownBy(() ->
      store.put(
        id,
        1,
        "0".repeat(64),
        new ByteArrayInputStream(new byte[] { 1 })
      )
    ).hasMessageContaining("Checksum");
    assertThatThrownBy(() -> store.get("../outside", 1)).isInstanceOf(
      StorageException.class
    );
    assertThatThrownBy(() ->
      store.put(id, 1, "0".repeat(64), new ByteArrayInputStream(new byte[10]))
    ).hasMessageContaining("limit");
    assertThat(store.used()).isZero();
  }

  @Test
  void stopAndIsolationArePersistedReversibleDataGates() throws Exception {
    var store = new NodeDiskStore(root.toString(), 100, "node");
    store.mode("STOPPED");
    assertThatThrownBy(store::requireOnline).isInstanceOf(
      StorageException.class
    );
    var restarted = new NodeDiskStore(root.toString(), 100, "node");
    assertThat(restarted.health().get("mode")).isEqualTo("STOPPED");
    restarted.mode("ISOLATED");
    assertThatThrownBy(restarted::requireOnline).isInstanceOf(
      StorageException.class
    );
    restarted.mode("ONLINE");
    assertThatCode(restarted::requireOnline).doesNotThrowAnyException();
  }
}
