# Signups del sitio → Google Sheets + email

Cada vez que alguien manda el **modal de Free Trial** o el **formulario de /contact**:

1. el servidor del sitio (`src/lib/signups.ts`) lo manda a este Apps Script,
2. el script agrega **una fila** en la hoja `Signups`, con las columnas `Received at`, `Form` y `Source page` más los campos del formulario,
3. y manda un **email** a `NOTIFY_EMAIL` con los datos. Si respondés ese email, le contestás directo al interesado.

Si la hoja no responde, el sitio intenta un email de respaldo por Resend (`[Not in sheet] …`), si `RESEND_API_KEY` está configurada. Si nada funciona, el visitante ve un error con el teléfono del gym. Nunca un "enviado" falso.

## 1. Instalar el script (una vez, ~10 min)

Hacelo con la cuenta Google que va a ser dueña de la hoja. Los emails salen desde esa cuenta.

1. Creá un Google Sheet llamado `Midland BJJ — Signups`.
2. **Extensions → Apps Script**. Reemplazá el contenido de `Code.gs` por el de [`Code.gs`](./Code.gs).
3. **Project Settings (⚙) → Script Properties**. Agregá:
   - `NOTIFY_EMAIL` = `Midlandbjj@yahoo.com` (o varios separados por coma).
   - `SHARED_SECRET` = un valor largo y aleatorio. Generalo en la terminal con `openssl rand -hex 32`. **No lo pegues en chats ni en Git.**
4. Elegí la función `setup` → **Run** → aceptá los permisos. Tiene que llegar el email `[Test] Midland BJJ signups are connected`.
5. **Deploy → New deployment → Web app**: *Execute as* **Me**, *Who has access* **Anyone**. Copiá la URL `https://script.google.com/macros/s/…/exec`.

"Anyone" es necesario para que Vercel pueda llamarlo. Sin el `SHARED_SECRET` correcto, el script rechaza todo.

## 2. Configurar Vercel

En el proyecto `bjj-midland` → **Settings → Environment Variables** (Production y Preview):

| Variable | Valor |
|----------|-------|
| `SIGNUPS_WEBHOOK_URL` | La URL `/exec` del paso 5 |
| `SIGNUPS_WEBHOOK_SECRET` | El mismo valor que `SHARED_SECRET` |
| `RESEND_API_KEY` | Opcional, solo para el email de respaldo |
| `RESEND_FROM` | Opcional. Sin dominio verificado en Resend, `onboarding@resend.dev` solo entrega al dueño de la cuenta Resend. |

Después hacé **Redeploy** para que tome las variables.

## 3. Probar

Mandá un Free Trial y un mensaje de /contact con datos de prueba. Tenés que ver dos filas en la hoja y dos emails. Después borrá esas filas.

## Notas

- Si cambiás `Code.gs`: **Deploy → Manage deployments → Edit → New version**. La URL no cambia.
- Un campo nuevo en un formulario aparece solo como columna nueva.
- Los valores que empiezan con `=`, `+`, `-` o `@` se guardan como texto, para evitar inyección de fórmulas al abrir en Excel.
- La hoja tiene datos personales, a veces de menores (programa Kids). Compartila solo con quien atiende los trials.
- Límite de Apps Script: ~100 emails/día con Gmail personal, ~1.500 con Google Workspace.
