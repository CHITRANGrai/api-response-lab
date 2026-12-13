const LINKS = {
  dashboard: "https://support-health-dashboard.vercel.app",
  guide: "https://support-health-guide.vercel.app",
  logs: "https://log-error-troubleshooter.vercel.app",
  faq: "https://support-faq-desk.vercel.app",
};

const ALLOWED_HOSTS = new Set([
  "api.open-meteo.com",
  "geocoding-api.open-meteo.com",
  "api.github.com",
  "httpbin.org",
]);

const HEADER_NAMES = ["date", "content-type", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "x-github-request-id"];

const WEATHER = {
  0: "clear",
  1: "mainly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "foggy",
  48: "foggy",
  51: "drizzle",
  61: "rain",
  63: "rain",
  65: "heavy rain",
  71: "snow",
  80: "rain showers",
  95: "a thunderstorm",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clear(node) {
  node.replaceChildren();
}

function allowed(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Only https calls are allowed from this page.");
  if (!ALLOWED_HOSTS.has(parsed.hostname)) throw new Error(`Host ${parsed.hostname} is not on the allow list.`);
  return url;
}

function pickHeaders(headers) {
  const picked = {};
  HEADER_NAMES.forEach((name) => {
    const value = headers.get(name);
    if (value) picked[name] = value;
  });
  return picked;
}

async function request(url, headers) {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(allowed(url), { headers, signal: controller.signal });
    const raw = await response.text();
    let body = raw;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = raw;
    }
    return {
      network: false,
      ok: response.ok,
      status: response.status,
      ms: Math.round(performance.now() - started),
      headers: pickHeaders(response.headers),
      body,
      url,
    };
  } catch (error) {
    const timedOut = error.name === "AbortError";
    return {
      network: true,
      ms: Math.round(performance.now() - started),
      message: timedOut ? "The call timed out after 12 seconds." : error.message,
      url,
    };
  } finally {
    clearTimeout(timer);
  }
}

function klass(result) {
  if (result.network) return "net";
  if (result.status >= 500) return "server";
  if (result.status >= 400) return "client";
  return "ok";
}

function label(result) {
  if (result.network) return "No HTTP response";
  if (result.status >= 500) return `${result.status} server error`;
  if (result.status >= 400) return `${result.status} client error`;
  return `${result.status} success`;
}

function scenarioList() {
  const city = document.querySelector("#city").value.trim();
  const username = document.querySelector("#username").value.trim();
  return [
    {
      id: "weather",
      title: "Weather for the city above",
      detail: "Open-Meteo, no key",
      run: () => weather(city),
    },
    {
      id: "unknown-city",
      title: "A city the service does not know",
      detail: "HTTP 200 with an empty list",
      run: () => weather("Narniazzz"),
    },
    {
      id: "github",
      title: "Look up the GitHub username",
      detail: "Public user, plus the rate limit",
      run: () => githubUser(username),
    },
    {
      id: "github-404",
      title: "A GitHub username that does not exist",
      detail: "Expect 404",
      run: () => githubUser("this-user-does-not-exist-cse-demo"),
    },
    {
      id: "github-401",
      title: "GitHub with a fake token",
      detail: "Expect 401. The token is not real.",
      run: () => githubAuthed(),
    },
    {
      id: "drill-400",
      title: "Status drill: 400",
      detail: "httpbin.org, not a real vendor",
      run: () => drill(400),
    },
    {
      id: "drill-429",
      title: "Status drill: 429",
      detail: "httpbin.org, not a real vendor",
      run: () => drill(429),
    },
    {
      id: "drill-500",
      title: "Status drill: 500",
      detail: "httpbin.org, not a real vendor",
      run: () => drill(500),
    },
  ];
}

function validCity(city) {
  return /^[\p{L}\p{M}][\p{L}\p{M} .,'-]{0,58}$/u.test(city);
}

function validUsername(username) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(username);
}

async function weather(city) {
  if (!validCity(city)) {
    return {
      stopped: true,
      title: "I did not send that city",
      customer: "The city has a character this form will not send. I would ask for a normal place name before calling the API. That avoids a bad request.",
      checks: ["Look at what was typed.", "Send one plain city name, such as Delhi or Paris."],
    };
  }
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
  const geo = await request(geoUrl);
  if (geo.network || !geo.ok) return { ...geo, scenario: "weather", city };
  const hit = geo.body && Array.isArray(geo.body.results) ? geo.body.results[0] : null;
  if (!hit) {
    return {
      ...geo,
      scenario: "empty-geo",
      city,
      empty: true,
    };
  }
  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`;
  const forecast = await request(forecastUrl);
  return { ...forecast, scenario: "weather", city: hit.name, country: hit.country, geoStatus: geo.status };
}

async function githubUser(username) {
  if (!validUsername(username)) {
    return {
      stopped: true,
      title: "I did not send that username",
      customer: "That is not a valid GitHub username, so I stopped before the call. GitHub usernames use letters, numbers, and single hyphens, up to 39 characters. I would check the spelling with the customer.",
      checks: ["Compare the username with the profile URL.", "Do not treat a typing mistake as an outage."],
    };
  }
  const result = await request(`https://api.github.com/users/${username}`, {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  });
  return { ...result, scenario: "github", username };
}

async function githubAuthed() {
  const result = await request("https://api.github.com/user", {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer github_pat_demo_invalid",
    "X-GitHub-Api-Version": "2022-11-28",
  });
  return { ...result, scenario: "github-401" };
}

async function drill(status) {
  const result = await request(`https://httpbin.org/status/${status}`, { Accept: "application/json" });
  return { ...result, scenario: `drill-${status}`, drill: status };
}

function customerCopy(result) {
  if (result.stopped) return { title: result.title, text: result.customer, checks: result.checks };
  if (result.network) {
    return {
      title: "The call never got a status code",
      text: "I could not reach the service from this browser. I would try once more. If it still fails, I would check whether this network blocks that site. I would not tell the customer their password or settings are wrong yet, because we never received a 4xx or a 5xx.",
      checks: [
        "A browser block (CORS), a timeout, or an offline network all look like this.",
        "This is different from a 500, which means the server did answer and then failed.",
        result.message,
      ],
    };
  }
  if (result.empty) {
    return {
      title: "Success, and the list is empty",
      text: `The weather service returned ${result.status}, and it has no city spelled "${result.city}". This is not an outage. A 200 with an empty list is not a 404. I would ask the customer to check the spelling.`,
      checks: ["Confirm the place name.", "Do not retry in a loop. The answer will stay empty until the name changes."],
    };
  }
  if (result.scenario === "weather" && result.ok && result.body && result.body.current) {
    const current = result.body.current;
    const sky = WEATHER[current.weather_code] || `weather code ${current.weather_code}`;
    return {
      title: "The integration answered",
      text: `The weather service answered for ${result.city}${result.country ? `, ${result.country}` : ""}. It is ${current.temperature_2m}°C and ${sky} right now. I would tell the customer the call succeeded and quote the number, not the raw JSON.`,
      checks: ["Quote the value the customer asked for.", "Mention the time zone on the payload if they compare it with a local clock."],
    };
  }
  if (result.scenario === "github" && result.ok && result.body) {
    const remaining = result.headers["x-ratelimit-remaining"];
    const limit = result.headers["x-ratelimit-limit"];
    return {
      title: "The user exists",
      text: `GitHub has @${result.body.login}. Public calls from this network share a limit${limit ? ` of ${limit} an hour` : ""}${remaining != null ? `, and ${remaining} are left on this response` : ""}. When the remaining count hits zero, the next call fails even though the username is valid.`,
      checks: ["Read X-RateLimit-Remaining before you blame the username.", "Unauthenticated GitHub calls are 60 an hour per IP. A demo key would raise that, and it does not belong in a public page."],
    };
  }
  if (result.status === 401) {
    return {
      title: "The key was rejected",
      text: "GitHub rejected the credentials. This demo sent a fake token on purpose, and it was never a real key. I would tell the customer to create a new token and update the integration. Sending the same key again will keep failing. I would not ask them to paste a token into chat.",
      checks: ["401 means the credentials are missing, expired, or wrong.", "403 would mean the key worked but is not allowed to do that action.", "404 on a username is a different problem: the name is not there."],
    };
  }
  if (result.status === 404) {
    return {
      title: "That name is not there",
      text: "The service answered, and it does not have that resource. For a GitHub user, I would check the spelling with the customer before I call it an outage.",
      checks: ["Compare the name with a link the customer already uses.", "A private resource can also look like a 404, so that the service does not reveal it exists."],
    };
  }
  if (result.status === 429 || result.drill === 429) {
    const retry = result.headers["retry-after"];
    return {
      title: "Too many requests",
      text: `The service is refusing calls for a while.${retry ? ` It asked us to wait ${retry} seconds.` : " I would stop retrying."} I would tell the customer their data is fine and the account hit a limit. Retrying immediately keeps the block going.`,
      checks: ["Wait for Retry-After, then send one call.", "This button uses httpbin.org so we can see a 429 without burning the GitHub limit."],
    };
  }
  if (result.status === 400) {
    return {
      title: "The request was rejected as invalid",
      text: "The server says our request was malformed. I would check the parameters we sent. I would not ask the customer to change their password. This button uses a status-code service so the 400 branch is visible without breaking a real account.",
      checks: ["Read the response body for the field it rejected.", "Fix the request, then send it once."],
    };
  }
  if (result.status >= 500) {
    const requestId = result.headers["x-github-request-id"];
    return {
      title: "The server failed",
      text: `The service answered with ${result.status}. The request reached them and failed on their side. I would wait a minute and try once. If it fails again, I would send them the time${requestId ? ` and request id ${requestId}` : ""}. I would tell the customer this is not their settings.`,
      checks: ["One retry is enough. A loop makes an incident worse.", "500 is their bug. 502, 503, and 504 are usually a gateway or an upstream that did not answer.", "This 500 drill is httpbin.org, unless the status came from GitHub or Open-Meteo."],
    };
  }
  if (result.status === 403) {
    return {
      title: "Signed in, but not allowed",
      text: "The service understood who we are and refused the action. I would check the token's scopes or the account role. I would also check the rate-limit headers, because GitHub uses 403 when a public IP is out of calls.",
      checks: ["Read the body. Rate limit and permissions are both 403 on GitHub.", "A new token does not help if the remaining count is zero."],
    };
  }
  return {
    title: `Status ${result.status}`,
    text: "I would read the status class before I advise the customer. 2xx means we have an answer, 4xx means change the request or the credentials, 5xx means the service failed and the customer should not change settings yet.",
    checks: ["Save the status, the time, and any request id.", "Do not retry a 4xx in a loop."],
  };
}

function renderResult(result) {
  const mount = document.querySelector("#result");
  clear(mount);
  mount.append(el("h2", null, "Result"));
  const copy = customerCopy(result);
  if (!result.stopped) {
    const badge = el("span", `badge ${klass(result)}`, label(result));
    const line = el("p", "meta-line");
    line.append(badge, document.createTextNode(`  ${result.ms} ms`));
    mount.append(line);
    mount.append(el("p", "meta-line", result.url || ""));
  }
  const say = el("div", "say");
  say.append(el("h3", null, "What I would tell the customer"), el("p", null, copy.text));
  if (copy.checks) {
    const list = el("ul", "checks");
    copy.checks.filter(Boolean).forEach((item) => list.append(el("li", null, item)));
    say.append(list);
  }
  mount.append(say);
  if (result.stopped || result.network) return;
  mount.append(el("h3", null, "Headers"));
  mount.append(el("pre", null, JSON.stringify(result.headers, null, 2)));
  mount.append(el("h3", null, "Body"));
  const bodyText = typeof result.body === "string" ? result.body : JSON.stringify(result.body, null, 2);
  mount.append(el("pre", null, bodyText.slice(0, 4000)));
}

function renderScenarios() {
  const list = document.querySelector("#scenario-list");
  clear(list);
  scenarioList().forEach((scenario) => {
    const button = el("button", null, scenario.title);
    button.type = "button";
    const detail = el("span", null, scenario.detail);
    detail.style.display = "block";
    detail.style.color = "#5f594e";
    detail.style.fontWeight = "500";
    button.append(detail);
    button.addEventListener("click", async () => {
      list.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", "false"));
      button.setAttribute("aria-pressed", "true");
      button.disabled = true;
      renderResult({ stopped: true, title: "Calling", customer: "Waiting for the response…", checks: [] });
      try {
        renderResult(await scenario.run());
      } finally {
        button.disabled = false;
      }
    });
    list.append(button);
  });
}

function related() {
  const mount = document.querySelector("#related");
  [
    ["Support health dashboard", LINKS.dashboard],
    ["Getting-started guide", LINKS.guide],
    ["Log troubleshooter", LINKS.logs],
    ["FAQ bot", LINKS.faq],
  ].forEach(([labelText, href], index) => {
    if (index) mount.append(document.createTextNode(" · "));
    const link = el("a", null, labelText);
    link.href = href;
    mount.append(link);
  });
}

document.querySelector("#city").addEventListener("change", renderScenarios);
document.querySelector("#username").addEventListener("change", renderScenarios);
related();
renderScenarios();
