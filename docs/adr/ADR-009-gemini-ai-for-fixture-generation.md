# ADR 9: Google Gemini AI para Generación de Fixtures

El sistema LSO necesita eventos deportivos realistas para testing y demostración. Los datos necesarios incluyen 10-50 partidos de fútbol por semana, equipos reales (Arsenal, Real Madrid, Bayern), ligas reales (Premier League, La Liga, Bundesliga), odds coherentes (1.5-5.0 basados en equipos), fechas para los próximos 7 días, y venues realistas (estadios conocidos).

Las opciones tradicionales tienen problemas significativos. Hardcoded data es tedioso de mantener, tiene odds estáticas no realistas, y fechas que expiran. APIs externas reales (como football-data.org) requieren API keys de pago, tienen rate limits estrictos (10 req/día gratis), crean dependencia externa en producción, y tienen implicaciones de GDPR/licensing con datos reales.

## Decisión

Nosotros usaremos Google Gemini 2.0 Flash para generar fixtures sintéticos. El LSO Generator Service expondrá un endpoint POST /generate que usará un GeminiClient para construir prompts estructurados solicitando partidos de fútbol en formato JSON con equipos reales, odds coherentes y fechas consistentes. La respuesta de Gemini se parseará, validará con schemas Zod, y publicará a RabbitMQ (lso.generator.output.queue).

## Justificación

Elegimos Gemini por varias razones: Google AI Studio otorga $300 USD de crédito para experimentación (costo cero en desarrollo), Gemini 2.0 Flash responde en <10 segundos (modelo rápido), tiene context window de 1M tokens para generar 100s de partidos, y tiene free tier generoso vs Anthropic/OpenAI.

Rechazamos Anthropic Claude porque no tiene crédito gratuito comparable a $300 de Google, pricing es $3/M tokens input vs Gemini Flash gratis, y aunque Claude tiene mejor calidad es innecesario para fixtures sintéticos.

Rechazamos OpenAI GPT-4 porque tiene costo de $10/M tokens, OpenAI removió trial credits (sin crédito gratuito), tiene rate limits más restrictivos en free tier, y aunque es mejor en razonamiento no es necesario para generación de datos.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Costo cero en desarrollo: $300 de crédito gratuito en Google AI Studio, suficiente para ~10M tokens (100k fixtures)
- Datos realistas: Equipos, ligas, estadios reales; odds coherentes basadas en contexto
- Flexibilidad: Cambiar prompt para agregar nuevos deportes; generar eventos con lesiones, clima, etc.
- Velocidad: Gemini 2.0 Flash responde en <10s para 20 partidos; suficientemente rápido para testing
- No dependencias externas críticas: Si Gemini falla, usamos fixtures cacheados; no impacta producción (solo generación)

**Negativas:**
- Latencia variable: API externa toma 5-20 segundos. Mitigado porque generación es background job, no user-facing
- Calidad inconsistente: AI puede generar odds ilógicas ocasionalmente. Mitigado con validación con Zod schemas y re-generación si inválido
- Dependencia de Google: Si Google AI Studio depreca Gemini, hay que migrar. Mitigado con abstracción GeminiClient que facilita swap
- Cuota limitada: Free tier tiene 60 requests/minuto. Aceptable porque solo generamos fixtures 1-2 veces/día
- No determinístico: Cada generación produce diferentes partidos. Esto es feature, no bug - da más variedad en testing
