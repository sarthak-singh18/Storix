package com.storix.api;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
@Profile("!node")
public class FrontendController {

  @GetMapping({ "/", "/app", "/app/{page}", "/docs" })
  String index() {
    return "forward:/index.html";
  }
}
