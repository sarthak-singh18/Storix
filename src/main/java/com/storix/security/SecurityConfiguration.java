package com.storix.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
public class SecurityConfiguration {

  @Bean
  @Order(1)
  SecurityFilterChain internal(
    HttpSecurity http,
    @Value("${storix.cluster-token}") String token
  ) throws Exception {
    return http
      .securityMatcher("/internal/**")
      .csrf(c -> c.disable())
      .sessionManagement(s ->
        s.sessionCreationPolicy(
          org.springframework.security.config.http.SessionCreationPolicy.STATELESS
        )
      )
      .authorizeHttpRequests(a -> a.anyRequest().permitAll())
      .addFilterBefore(
        new OncePerRequestFilter() {
          @Override
          protected void doFilterInternal(
            HttpServletRequest req,
            HttpServletResponse res,
            FilterChain chain
          ) throws ServletException, IOException {
            String provided = req.getHeader("X-Cluster-Token");
            if (
              provided == null ||
              !MessageDigest.isEqual(
                token.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8)
              )
            ) {
              res.setStatus(401);
              res.setContentType("application/json");
              res
                .getWriter()
                .write("{\"message\":\"Cluster authentication required\"}");
              return;
            }
            chain.doFilter(req, res);
          }
        },
        UsernamePasswordAuthenticationFilter.class
      )
      .build();
  }

  @Bean
  @Order(2)
  SecurityFilterChain application(HttpSecurity http) throws Exception {
    return http
      .authorizeHttpRequests(a ->
        a
          .requestMatchers(
            "/actuator/health",
            "/hello",
            "/api/v1/auth/session",
            "/api/v1/auth/login",
            "/api/v1/public/topology",
            "/error"
          )
          .permitAll()
          .requestMatchers(HttpMethod.GET, "/api/**")
          .hasAnyRole("ADMIN", "VIEWER")
          .requestMatchers("/api/**")
          .hasRole("ADMIN")
          .anyRequest()
          .permitAll()
      )
      .csrf(c ->
        c.csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
      )
      .formLogin(f ->
        f
          .loginProcessingUrl("/api/v1/auth/login")
          .successHandler((req, res, auth) -> {
            res.setContentType("application/json");
            res.getWriter().write("{\"authenticated\":true}");
          })
          .failureHandler((req, res, e) -> {
            res.setStatus(401);
            res.setContentType("application/json");
            res
              .getWriter()
              .write("{\"message\":\"Invalid username or password\"}");
          })
      )
      .logout(l ->
        l
          .logoutUrl("/api/v1/auth/logout")
          .logoutSuccessHandler((req, res, auth) -> res.setStatus(204))
      )
      .httpBasic(Customizer.withDefaults())
      .exceptionHandling(e ->
        e
          .authenticationEntryPoint((req, res, ex) -> {
            res.setStatus(401);
            res.setContentType("application/json");
            res
              .getWriter()
              .write("{\"message\":\"Sign in to access the cluster\"}");
          })
          .accessDeniedHandler((req, res, ex) -> {
            res.setStatus(403);
            res.setContentType("application/json");
            res
              .getWriter()
              .write("{\"message\":\"Access denied or invalid CSRF token\"}");
          })
      )
      .headers(h ->
        h.contentSecurityPolicy(c ->
          c.policyDirectives(
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
          )
        )
      )
      .build();
  }

  @Bean
  UserDetailsService users(
    @Value("${storix.admin-user}") String user,
    @Value("${storix.admin-password}") String password,
    @Value("${storix.viewer-password}") String viewer
  ) {
    var encoder = new BCryptPasswordEncoder();
    return new InMemoryUserDetailsManager(
      User.withUsername(user)
        .password("{bcrypt}" + encoder.encode(password))
        .roles("ADMIN")
        .build(),
      User.withUsername("viewer")
        .password("{bcrypt}" + encoder.encode(viewer))
        .roles("VIEWER")
        .build()
    );
  }
}
