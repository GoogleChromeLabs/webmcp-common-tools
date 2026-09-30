# Weather (`weather`)

Weather sites and portals: current conditions, hourly and daily forecasts, severe-weather alerts and air quality. Every tool takes a free-text location (city, postal code, saved name or 'current location'), and one forecast call returns current conditions, hourly/daily periods and active alert headlines, so 'do I need an umbrella?' is a single call.

Examples: weather.com, accuweather.com, msn.com, yandex.ru. Schema.org: WeatherForecast, WeatherAlert, Observation, Place.

Extensions: WeatherForecast (Schema.org has no weather or forecast type; a forecast is a time series of predicted conditions for a Place (current + hourly + daily periods).); WeatherAlert (No Schema.org type for official hazard warnings (watch/warning/advisory with severity, area and validity). SpecialAnnouncement is scoped to organisational updates (e.g. COVID-19) and lacks severity/expiry semantics.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Current conditions plus hourly and/or daily forecast for a location, with active alert headlines. One call answers 'is it raining', 'do I need an umbrella at 5pm' or 'what's the weekend like'. Set hourly=true for times within the next 48h; set days to cover the date asked about.
get_weather_forecast(location: string, days?: integer, hourly?: boolean, unitSystem?: "metric"|"imperial") => { location: string, unitSystem?: string, current: { temperature: number, feelsLike?: number, conditions: string, humidity?: number, windSpeed?: number, uvIndex?: number, nextHourSummary?: string }, hourly?: { time: string, temperature: number, conditions?: string, precipitationProbability: number }[], daily: { date: string, temperatureMax: number, temperatureMin: number, conditions?: string, precipitationProbability: number, sunrise?: string, sunset?: string }[], alerts?: AlertSummary[] }

// [R] Full text of active official watches, warnings and advisories for a location: area, timing and what to do. Use when the user asks about severe weather or wants details behind an alert headline from get_weather_forecast.
get_weather_alerts(location: string, minSeverity?: "minor"|"moderate"|"severe"|"extreme") => { alerts: { alertId: string, headline: string, severity: string, areaServed?: string, validFrom?: string, expires: string, summary?: string, instructions?: string, issuedBy?: string }[] }

// [R] Current air quality index (AQI), health category, dominant pollutant and pollen levels for a location, plus a short daily AQI outlook. Use for smoke, allergy or 'is it safe to run outside' questions.
get_air_quality(location: string) => { location: string, aqi: integer, category: "good"|"moderate"|"unhealthy_sensitive"|"unhealthy"|"very_unhealthy"|"hazardous", dominantPollutant?: string, healthAdvice?: string, pollen?: { tree?: string, grass?: string, weed?: string }, outlook?: { date?: string, aqi?: integer, category?: string }[] }

// [W] Add a place to the user's saved/favorite locations, optionally with a label like 'Home' or 'Cabin' that other tools then accept as location.
save_location(location: string, label?: string) => { savedLocationId: string, location: string, label?: string }

// [WA] Turn on free push/email notifications when official alerts at or above a severity are issued for a location. Only call when the user asks to be notified.
subscribe_weather_alerts(location: string, minSeverity?: "minor"|"moderate"|"severe"|"extreme", channel?: "push"|"email") => { subscriptionId: string, location: string, minSeverity?: string, channel?: string }

```

## Entities

```ts
type AlertSummary = { alertId: string, headline: string, severity: "minor"|"moderate"|"severe"|"extreme", expires?: string }
```

## CUJs (optimal paths)

- **What's the weather right now?** (high, 1 call): `get_weather_forecast({ location: $user.location, days: 1 })`
- **Do I need an umbrella / will it rain at a given time?** (high, 1 call): `get_weather_forecast({ location: $user.location, hourly: true })`
- **See the forecast for the weekend or next 10 days** (high, 1 call): `get_weather_forecast({ location: $user.location, days: $user.days })`
- **Check severe weather warnings and what to do** (medium, 1 call): `get_weather_alerts({ location: $user.location })`
- **Check air quality or pollen** (medium, 1 call): `get_air_quality({ location: $user.location })`
- **Save a place to favorites** (low, 1 call): `save_location({ location: $user.location, label: $user.label })`
- **Get notified about severe weather** (low, 1 call): `subscribe_weather_alerts({ location: $user.location })`
