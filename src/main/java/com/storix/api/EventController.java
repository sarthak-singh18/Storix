package com.storix.api;

import com.storix.domain.Models.Event;
import com.storix.events.EventService;
import com.storix.metadata.MetadataStore;
import java.util.List;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@Profile("!node")
@RequestMapping("/api/v1/events")
public class EventController {

  private final MetadataStore db;
  private final EventService events;

  public EventController(MetadataStore db, EventService events) {
    this.db = db;
    this.events = events;
  }

  @GetMapping
  List<Event> list(@RequestParam(defaultValue = "300") int limit) {
    return db.events(limit);
  }

  @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter stream() {
    return events.subscribe();
  }
}
