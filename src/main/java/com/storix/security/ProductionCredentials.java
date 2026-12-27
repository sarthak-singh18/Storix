package com.storix.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/** Public deployments must not accept the credentials committed for local development. */
@Configuration
@Profile("production")
public class ProductionCredentials {

  public ProductionCredentials(
    @Value("${storix.admin-password}") String admin,
    @Value("${storix.viewer-password}") String viewer,
    @Value("${storix.cluster-token}") String cluster
  ) {
    validate(admin, viewer, cluster);
  }

  public static void validate(String admin, String viewer, String cluster) {
    require(admin, "storix-local-admin", 16, "STORIX_ADMIN_PASSWORD");
    require(viewer, "storix-local-viewer", 16, "STORIX_VIEWER_PASSWORD");
    require(cluster, "storix-local-cluster-secret", 32, "STORIX_CLUSTER_TOKEN");
    if (
      admin.equals(viewer) || admin.equals(cluster) || viewer.equals(cluster)
    ) {
      throw new IllegalStateException(
        "Production administrator, viewer, and cluster credentials must be different."
      );
    }
  }

  private static void require(
    String value,
    String development,
    int minimum,
    String name
  ) {
    if (
      value == null || value.equals(development) || value.length() < minimum
    ) {
      throw new IllegalStateException(
        "Set " +
          name +
          " to a unique deployment secret of at least " +
          minimum +
          " characters."
      );
    }
  }
}
