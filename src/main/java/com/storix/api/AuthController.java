package com.storix.api;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

  private final boolean localDevelopment;

  public AuthController(
    @Value("${storix.show-development-credentials:true}") boolean show,
    @Value("${storix.admin-password}") String admin,
    @Value("${storix.viewer-password}") String viewer
  ) {
    localDevelopment =
      show &&
      admin.equals("storix-local-admin") &&
      viewer.equals("storix-local-viewer");
  }

  @GetMapping("/session")
  Map<String, Object> session(Authentication auth, CsrfToken csrf) {
    boolean signed = auth != null && auth.isAuthenticated();
    return Map.of(
      "authenticated",
      signed,
      "username",
      signed ? auth.getName() : "",
      "role",
      signed
        ? auth
            .getAuthorities()
            .iterator()
            .next()
            .getAuthority()
            .replace("ROLE_", "")
        : "",
      "localDevelopment",
      localDevelopment,
      "csrfToken",
      csrf.getToken()
    );
  }
}
