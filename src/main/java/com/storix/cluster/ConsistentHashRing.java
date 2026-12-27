package com.storix.cluster;

import com.storix.domain.Models.Node;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Stable 64-bit unsigned ring, 64 virtual nodes per physical member. */
public class ConsistentHashRing {

  public static final int VIRTUAL_NODES = 64;
  private final NavigableMap<Long, String> ring = new TreeMap<>(
    Long::compareUnsigned
  );

  public ConsistentHashRing(List<Node> nodes) {
    nodes
      .stream()
      .filter(n -> !n.removed())
      .forEach(n -> {
        for (int i = 0; i < VIRTUAL_NODES; i++) ring.put(
          hash(n.id() + ":" + i),
          n.id()
        );
      });
  }

  public static long hash(String value) {
    try {
      var bytes = MessageDigest.getInstance("SHA-256").digest(
        value.getBytes(StandardCharsets.UTF_8)
      );
      return java.nio.ByteBuffer.wrap(bytes).getLong();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public List<String> owners(String key, int count) {
    var result = new LinkedHashSet<String>();
    for (var e : ring.tailMap(hash(key), true).values()) {
      result.add(e);
      if (result.size() == count) return List.copyOf(result);
    }
    for (var e : ring.values()) {
      result.add(e);
      if (result.size() == count) break;
    }
    return List.copyOf(result);
  }

  public List<Map<String, Object>> positions() {
    return ring
      .entrySet()
      .stream()
      .map(e ->
        Map.<String, Object>of(
          "hash",
          Long.toUnsignedString(e.getKey()),
          "position",
          (e.getKey() >>> 1) / (double) Long.MAX_VALUE,
          "nodeId",
          e.getValue()
        )
      )
      .toList();
  }
}
