package com.storix.metadata;

import com.storix.api.StorageException;
import com.storix.domain.Models.*;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Profile("!node")
public class MetadataStore {

  private final JdbcTemplate db;

  public MetadataStore(JdbcTemplate db) {
    this.db = db;
  }

  private Node readNode(ResultSet s, int row) throws SQLException {
    return new Node(
      s.getString("id"),
      s.getString("endpoint"),
      s.getString("state"),
      s.getString("heartbeat"),
      s.getLong("latency"),
      s.getLong("capacity"),
      s.getLong("used_bytes"),
      s.getInt("failures"),
      s.getBoolean("removed")
    );
  }

  private ObjectVersion readObject(ResultSet s, int row) throws SQLException {
    return new ObjectVersion(
      s.getString("object_id"),
      s.getLong("version"),
      s.getString("name"),
      s.getString("content_type"),
      s.getLong("size_bytes"),
      s.getString("checksum"),
      s.getString("created_at"),
      s.getBoolean("deleted")
    );
  }

  public List<Node> nodes() {
    return db.query(
      "SELECT * FROM cluster_nodes WHERE removed=FALSE ORDER BY id",
      this::readNode
    );
  }

  public Node node(String id) {
    return db
      .query("SELECT * FROM cluster_nodes WHERE id=?", this::readNode, id)
      .stream()
      .findFirst()
      .orElseThrow(() -> StorageException.notFound("Node not found"));
  }

  public void register(String id, String endpoint) {
    if (
      db.queryForObject(
        "SELECT COUNT(*) FROM cluster_nodes WHERE id=?",
        Integer.class,
        id
      ) > 0
    ) db.update(
      "UPDATE cluster_nodes SET endpoint=?,removed=FALSE,state='RECOVERING',failures=0 WHERE id=?",
      endpoint,
      id
    );
    else db.update(
      "INSERT INTO cluster_nodes(id,endpoint,state) VALUES (?,?,'RECOVERING')",
      id,
      endpoint
    );
  }

  public void health(
    String id,
    String state,
    String heartbeat,
    long latency,
    long capacity,
    long used,
    int failures
  ) {
    db.update(
      "UPDATE cluster_nodes SET state=?,heartbeat=?,latency=?,capacity=?,used_bytes=?,failures=? WHERE id=?",
      state,
      heartbeat,
      latency,
      capacity,
      used,
      failures,
      id
    );
  }

  public void remove(String id) {
    db.update("UPDATE cluster_nodes SET removed=TRUE WHERE id=?", id);
  }

  public void restoreMember(String id) {
    db.update("UPDATE cluster_nodes SET removed=FALSE WHERE id=?", id);
  }

  public Policy policy() {
    var all = db.query("SELECT n,w,r FROM cluster_policy WHERE id=1", (s, i) ->
      new Policy(s.getInt(1), s.getInt(2), s.getInt(3))
    );
    if (all.isEmpty()) {
      db.update("INSERT INTO cluster_policy(id,n,w,r) VALUES(1,3,2,2)");
      return new Policy(3, 2, 2);
    }
    return all.getFirst();
  }

  public void policy(Policy p) {
    db.update(
      "UPDATE cluster_policy SET n=?,w=?,r=? WHERE id=1",
      p.n(),
      p.w(),
      p.r()
    );
  }

  public List<ObjectVersion> objects(boolean includeDeleted) {
    return db.query(
      "SELECT v.* FROM object_versions v JOIN objects o ON o.id=v.object_id AND o.current_version=v.version" +
        (includeDeleted ? "" : " WHERE v.deleted=FALSE") +
        " ORDER BY v.created_at DESC",
      this::readObject
    );
  }

  public ObjectVersion object(String id) {
    return db
      .query(
        "SELECT v.* FROM object_versions v JOIN objects o ON o.id=v.object_id AND o.current_version=v.version WHERE o.id=?",
        this::readObject,
        id
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> StorageException.notFound("Object not found"));
  }

  public List<ObjectVersion> versions(String id) {
    return db.query(
      "SELECT * FROM object_versions WHERE object_id=? ORDER BY version DESC",
      this::readObject,
      id
    );
  }

  public List<ObjectVersion> allVersions() {
    return db.query(
      "SELECT * FROM object_versions ORDER BY created_at",
      this::readObject
    );
  }

  public ObjectVersion version(String id, long version) {
    return versions(id)
      .stream()
      .filter(v -> v.version() == version)
      .findFirst()
      .orElseThrow(() -> StorageException.notFound("Version not found"));
  }

  @Transactional
  public void commit(ObjectVersion v, List<Replica> replicas) {
    db.update(
      "INSERT INTO object_versions(object_id,version,name,content_type,size_bytes,checksum,created_at,deleted) VALUES(?,?,?,?,?,?,?,?)",
      v.id(),
      v.version(),
      v.name(),
      v.contentType(),
      v.size(),
      v.checksum(),
      v.createdAt(),
      v.deleted()
    );
    if (v.version() == 1) db.update(
      "INSERT INTO objects(id,current_version) VALUES(?,?)",
      v.id(),
      v.version()
    );
    else db.update(
      "UPDATE objects SET current_version=? WHERE id=?",
      v.version(),
      v.id()
    );
    replicas.forEach(this::replica);
  }

  public List<Replica> replicas(String id, long version) {
    return db.query(
      "SELECT * FROM replicas WHERE object_id=? AND version=? ORDER BY node_id",
      (s, i) ->
        new Replica(
          s.getString("object_id"),
          s.getLong("version"),
          s.getString("node_id"),
          s.getString("state"),
          s.getString("hint_target"),
          s.getString("verified_at")
        ),
      id,
      version
    );
  }

  @Transactional
  public void replica(Replica r) {
    db.update(
      "DELETE FROM replicas WHERE object_id=? AND version=? AND node_id=?",
      r.objectId(),
      r.version(),
      r.nodeId()
    );
    db.update(
      "INSERT INTO replicas(object_id,version,node_id,state,hint_target,verified_at) VALUES(?,?,?,?,?,?)",
      r.objectId(),
      r.version(),
      r.nodeId(),
      r.state(),
      r.hintTarget(),
      r.verifiedAt()
    );
  }

  public void dropReplica(Replica r) {
    db.update(
      "DELETE FROM replicas WHERE object_id=? AND version=? AND node_id=?",
      r.objectId(),
      r.version(),
      r.nodeId()
    );
  }

  public void event(Event e) {
    db.update(
      "INSERT INTO cluster_events(id,occurred_at,severity,component,node_id,object_id,event_type,description,bytes) VALUES(?,?,?,?,?,?,?,?,?)",
      e.id(),
      e.timestamp(),
      e.severity(),
      e.component(),
      e.nodeId(),
      e.objectId(),
      e.type(),
      e.description(),
      e.bytes()
    );
  }

  public List<Event> events(int limit) {
    return db.query(
      "SELECT * FROM cluster_events ORDER BY occurred_at DESC LIMIT ?",
      (s, i) ->
        new Event(
          s.getString("id"),
          s.getString("occurred_at"),
          s.getString("severity"),
          s.getString("component"),
          s.getString("node_id"),
          s.getString("object_id"),
          s.getString("event_type"),
          s.getString("description"),
          s.getLong("bytes")
        ),
      Math.min(Math.max(limit, 1), 2000)
    );
  }

  public long eventCount(String type) {
    return db.queryForObject(
      "SELECT COUNT(*) FROM cluster_events WHERE event_type=?",
      Long.class,
      type
    );
  }
}
