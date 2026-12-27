package com.storix.api;

import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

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
      "csrfToken",
      csrf.getToken()
    );
  }
}
