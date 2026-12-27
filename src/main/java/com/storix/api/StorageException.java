package com.storix.api;

import org.springframework.http.HttpStatus;

public class StorageException extends RuntimeException {

  private final HttpStatus status;

  public StorageException(HttpStatus status, String message) {
    super(message);
    this.status = status;
  }

  public HttpStatus status() {
    return status;
  }

  public static StorageException unavailable(String message) {
    return new StorageException(HttpStatus.SERVICE_UNAVAILABLE, message);
  }

  public static StorageException badRequest(String message) {
    return new StorageException(HttpStatus.BAD_REQUEST, message);
  }

  public static StorageException notFound(String message) {
    return new StorageException(HttpStatus.NOT_FOUND, message);
  }
}
