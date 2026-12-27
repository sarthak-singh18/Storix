package com.storix.events;

import com.storix.domain.Models.Event;
import com.storix.metadata.MetadataStore;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
@Profile("!node")
public class EventService {

  private final MetadataStore store;
  private final CopyOnWriteArrayList<SseEmitter> clients =
    new CopyOnWriteArrayList<>();

  public EventService(MetadataStore store) {
    this.store = store;
  }

  public void emit(
    String type,
    String severity,
    String component,
    String node,
    String object,
    String description,
    long bytes
  ) {
    var event = new Event(
      UUID.randomUUID().toString(),
      Instant.now().toString(),
      severity,
      component,
      node,
      object,
      type,
      description,
      bytes
    );
    store.event(event);
    LoggerFactory.getLogger(EventService.class).info(
      "type={} node={} object={} description={}",
      type,
      node,
      object,
      description
    );
    clients.forEach(c -> {
      try {
        c.send(
          SseEmitter.event().id(event.id()).name("cluster-event").data(event)
        );
      } catch (Exception e) {
        clients.remove(c);
        c.complete();
      }
    });
  }

  public SseEmitter subscribe() {
    var c = new SseEmitter(55_000L);
    clients.add(c);
    c.onCompletion(() -> clients.remove(c));
    c.onTimeout(() -> {
      clients.remove(c);
      c.complete();
    });
    c.onError(e -> clients.remove(c));
    try {
      c.send(SseEmitter.event().name("connected").data("Storix event stream"));
    } catch (Exception e) {
      clients.remove(c);
    }
    return c;
  }

  @Scheduled(fixedDelay = 20000)
  public void keepalive() {
    clients.forEach(c -> {
      try {
        c.send(SseEmitter.event().comment("keepalive"));
      } catch (Exception e) {
        clients.remove(c);
        c.complete();
      }
    });
  }
}
