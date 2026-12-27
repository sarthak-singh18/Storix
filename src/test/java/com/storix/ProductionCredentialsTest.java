package com.storix;

import static org.assertj.core.api.Assertions.*;

import com.storix.security.ProductionCredentials;
import org.junit.jupiter.api.Test;

class ProductionCredentialsTest {

  @Test
  void rejectsDevelopmentPasswords() {
    assertThatThrownBy(() ->
      ProductionCredentials.validate(
        "storix-local-admin",
        "v".repeat(20),
        "c".repeat(40)
      )
    ).hasMessageContaining("STORIX_ADMIN_PASSWORD");
  }

  @Test
  void rejectsShortInternalTokens() {
    assertThatThrownBy(() ->
      ProductionCredentials.validate("a".repeat(20), "v".repeat(20), "short")
    ).hasMessageContaining("STORIX_CLUSTER_TOKEN");
  }

  @Test
  void rejectsSharingAdministratorAndViewerPasswords() {
    assertThatThrownBy(() ->
      ProductionCredentials.validate(
        "a".repeat(20),
        "a".repeat(20),
        "c".repeat(40)
      )
    ).hasMessageContaining("must be different");
  }

  @Test
  void permitsDistinctDeploymentCredentials() {
    assertThatCode(() ->
      ProductionCredentials.validate(
        "a".repeat(20),
        "v".repeat(20),
        "c".repeat(40)
      )
    ).doesNotThrowAnyException();
  }
}
