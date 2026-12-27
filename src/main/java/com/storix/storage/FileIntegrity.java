package com.storix.storage;

import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.HexFormat;

public final class FileIntegrity {

  private FileIntegrity() {}

  public static String checksum(Path path) throws IOException {
    try (var in = Files.newInputStream(path)) {
      var digest = MessageDigest.getInstance("SHA-256");
      byte[] buffer = new byte[65536];
      int n;
      while ((n = in.read(buffer)) != -1) digest.update(buffer, 0, n);
      return HexFormat.of().formatHex(digest.digest());
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  public static long copyBounded(
    InputStream in,
    Path target,
    long limit
  ) throws IOException {
    long total = 0;
    byte[] buffer = new byte[65536];
    int n;
    try (var out = Files.newOutputStream(target)) {
      while ((n = in.read(buffer)) != -1) {
        total += n;
        if (total > limit) throw new IOException(
          "Object exceeds size or capacity limit"
        );
        out.write(buffer, 0, n);
      }
    }
    return total;
  }

  public static void delete(Path path) {
    if (path != null) try {
      Files.deleteIfExists(path);
    } catch (IOException ignored) {}
  }
}
