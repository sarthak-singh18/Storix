package com.storix;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(
  properties = {
    "spring.datasource.url=jdbc:h2:mem:context;MODE=PostgreSQL",
    "storix.nodes=",
    "storix.scheduling=false",
  }
)
class StorixApplicationTests {

  @Test
  void contextLoads() {}
}
