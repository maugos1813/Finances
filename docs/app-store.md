# Finanzas en la App Store

Todo lo que pide App Store Connect, listo para copiar. Los valores entre «» los decides tú.

## 1. Crear la app en App Store Connect

En https://appstoreconnect.apple.com → **Apps** → **+** → **Nueva app**:

| Campo | Valor |
|---|---|
| Plataformas | iOS |
| Nombre | Finanzas: diezmo y gastos *(si está ocupado, prueba «Finanzas – Diezmo y Gastos» o «Mi diezmo y gastos»)* |
| Idioma principal | Español (España) *(o Español (México) si prefieres)* |
| ID de paquete (Bundle ID) | com.maugos.finanzas *(ya aparece en la lista: lo registró Xcode)* |
| SKU | finanzas-ios-1 |
| Acceso de usuarios | Acceso total |

## 2. Información de la app

| Campo | Valor (límite) |
|---|---|
| Subtítulo (30) | Ingresos, diezmo y presupuesto |
| Categoría principal | Finanzas |
| Categoría secundaria | Productividad *(opcional)* |
| Precio | Gratis |
| URL de política de privacidad | https://finanzas-qht9.onrender.com/privacidad |
| URL de soporte | https://finanzas-qht9.onrender.com/privacidad *(o una página con tu correo de contacto)* |
| Derechos de autor | 2026 Mauro Agostinelli |

**Palabras clave (100):**

```
diezmo,gastos,presupuesto,ahorro,ingresos,beca,ofrenda,iglesia,metas,dinero,cuentas,mensual
```

**Texto promocional (170):**

```
Anota tus ingresos, aparta tu diezmo y controla tus gastos del mes en un solo lugar. Simple, privado y sin publicidad.
```

**Descripción:**

```
Finanzas te ayuda a ordenar el dinero del mes de forma simple y tranquila.

• Ingresos: anota tu sueldo, beca o cualquier ingreso extra.
• Diezmo: créalo como gasto fijo, márcalo como pagado y guarda la foto del comprobante.
• Gastos: registra lo que gastas por categoría y ve cuánto te queda disponible.
• Presupuesto: reparte tu dinero por categorías y recibe avisos cuando te acercas al límite.
• Gastos fijos: alquiler, servicios o diezmo se agregan solos cada mes.
• Ahorro y metas: separa dinero para tus objetivos y mira tu avance.
• Historial: revisa cada mes del año y exporta tus datos en CSV.
• Face ID: entra a tus finanzas sin escribir la contraseña.

Tus datos son tuyos: no mostramos publicidad, no vendemos información y puedes borrar tu cuenta cuando quieras desde Ajustes.
```

**Novedades de esta versión:** `Primera versión.`

## 3. Clasificación por edad

Responde **No / Ninguno** a todo → resulta **4+**.

## 4. Privacidad de la app («Etiqueta de privacidad»)

¿Recopilas datos? **Sí**. Marca solo esto:

| Tipo de dato | Uso | ¿Vinculado al usuario? | ¿Rastreo? |
|---|---|---|---|
| Información de contacto → Dirección de correo | Funcionalidad de la app | Sí | No |
| Información de contacto → Nombre | Funcionalidad de la app | Sí | No |
| Información financiera → Otra información financiera | Funcionalidad de la app | Sí | No |
| Contenido del usuario → Fotos o vídeos | Funcionalidad de la app | Sí | No |

No uses «Rastreo» en ningún dato: la app no tiene publicidad ni analítica de terceros.
Face ID no se declara: el rostro nunca sale del teléfono.

## 5. Cifrado (exportación)

Ya está resuelto en la app (`ITSAppUsesNonExemptEncryption = NO`): solo usa HTTPS estándar.
App Store Connect no debería preguntar; si lo hace, responde que **no** usa cifrado propio.

## 6. Capturas de pantalla

Obligatorias: **iPhone de 6,9"** (1290 × 2796). Entre 3 y 10 imágenes.
Toma las capturas en tu iPhone 13 con la cuenta de prueba (botón lateral + subir volumen) y
pásalas a la Mac; se convierten al tamaño pedido con:

```bash
mkdir -p capturas-6.9 && for f in capturas/*.PNG; do sips -z 2796 1290 "$f" --out "capturas-6.9/$(basename "$f")"; done
```

Sugeridas, en este orden: Inicio · Gastos (con diezmo pagado) · Presupuesto · Ahorro y metas · Historial.

## 7. Información para la revisión

- **Inicio de sesión requerido:** Sí. Cuenta de prueba: «correo y contraseña de la cuenta de demostración».
- **Notas para el revisor:**

```
Finanzas is a personal budgeting app (Spanish). Use the demo account to sign in.
Face ID is optional: it can be turned on in Ajustes (Settings) after signing in with the password.
Users can delete their account in Ajustes > Eliminar mi cuenta.
The app does not include payments, ads or third-party sign-in.
```

## 8. Subir la compilación

Tras crear la app (paso 1), la compilación se sube desde la Mac con Xcode
(cuenta de desarrollador ya conectada). En App Store Connect aparece en **TestFlight** a los
10–30 minutos; luego se elige en la versión 1.0 y se envía a revisión.

> Antes de enviar a revisión: el plan gratis de Render tarda ~50 s en despertar. Si el revisor
> abre la app y no carga, la rechazan. Conviene el plan Starter (~US$7/mes) o, al menos,
> abrir la app justo antes de que la revisen.
