package com.storix;

import static org.assertj.core.api.Assertions.*;

import com.storix.cluster.ConsistentHashRing;
import com.storix.domain.Models.Node;
import java.util.*;
import org.junit.jupiter.api.Test;

class ConsistentHashRingTest {

  private Node node(String id) {
    return new Node(id, "http://localhost", "HEALTHY", null, 0, 0, 0, 0, false);
  }

  @Test
  void stableDistinctOwnersAndVirtualPositions() {
    var nodes = List.of(node("a"), node("b"), node("c"), node("d"));
    var a = new ConsistentHashRing(nodes);
    var b = new ConsistentHashRing(nodes.reversed());
    assertThat(a.positions()).hasSize(256);
    for (int i = 0; i < 1000; i++) {
      var key = "object-" + i;
      assertThat(a.owners(key, 3))
        .hasSize(3)
        .doesNotHaveDuplicates()
        .isEqualTo(b.owners(key, 3));
    }
  }

  @Test
  void joinsMoveOnlyKeysOwnedByTheNewNode() {
    var nodes = List.of(node("a"), node("b"), node("c"), node("d"));
    var before = new ConsistentHashRing(nodes);
    var after = new ConsistentHashRing(
      List.of(node("a"), node("b"), node("c"), node("d"), node("e"))
    );
    int changed = 0;
    for (int i = 0; i < 5000; i++) {
      String key = "key-" + i;
      if (!before.owners(key, 1).equals(after.owners(key, 1))) {
        changed++;
        assertThat(after.owners(key, 1)).containsExactly("e");
      }
    }
    assertThat(changed).isBetween(400, 1800);
  }

  @Test
  void emptyRingHasNoOwners() {
    assertThat(new ConsistentHashRing(List.of()).owners("x", 3)).isEmpty();
  }
}
