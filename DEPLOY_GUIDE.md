# STREAMBOX - Guía de Despliegue Online (Siempre Encendido)

Esta guía te lleva paso a paso para poner STREAMBOX en línea (sin necesidad de tu PC encendido) y usarlo desde iPhone/iPad.

## Requisitos
- Cuenta gratuita en [Vercel](https://vercel.com) (alojamiento de la app)
- Cuenta gratuita en [Cloudflare](https://cloudflare.com) (proxy CORS para MKV)
- Un par de minutos

---

## PASO 1: Subir el código a GitHub

Si aún no tienes el código en GitHub:

```bash
cd C:\Users\Mia\Projects\streambox
git init
git add .
git commit -m "STREAMBOX listo para desplegar"
```

Luego crea un repositorio en [github.com](https://github.com/new) y sube el código:

```bash
git remote add origin https://github.com/TU-USUARIO/streambox.git
git branch -M main
git push -u origin main
```

> **Importante:** El archivo `.env` NO debe subirse a GitHub (contiene tu URL del proxy). Está en `.gitignore`.

---

## PASO 2: Desplegar la app en Vercel

1. Ve a [vercel.com](https://vercel.com) y regístrate/inicia sesión con tu cuenta de GitHub.
2. Haz clic en **"Add New Project"**.
3. Selecciona tu repositorio `streambox`.
4. En "Framework Preset" selecciona **Vite**.
5. Haz clic en **Deploy**.
6. Espera a que termine (unos 2 minutos).
7. Copia la URL que te da Vercel, por ejemplo: `https://streambox-xxx.vercel.app`

Eso es todo. Tu app está online las 24 horas.

---

## PASO 3: Crear el proxy de Cloudflare Worker

Esto permite leer las pistas de audio y subtítulos de archivos MKV desde iPhone/iPad.

1. Ve a [workers.cloudflare.com](https://workers.cloudflare.com/) e inicia sesión.
2. Haz clic en **"Create a Service"** o **"Create a Worker"**.
3. Ponle un nombre, por ejemplo: `streambox-proxy`.
4. Selecciona la plantilla **"HTTP Handler"** (o "Blank").
5. Borra todo el código predeterminado y pega el contenido del archivo `cloudflare-worker.js` que está en este proyecto.
6. Haz clic en **"Save and Deploy"**.
7. Copia la URL del Worker, por ejemplo: `https://streambox-proxy.tu-subdominio.workers.dev`

---

## PASO 4: Configurar las variables de entorno en Vercel

1. Ve a tu proyecto en [vercel.com](https://vercel.com/dashboard).
2. Ve a **Settings** → **Environment Variables**.
3. Agrega estas dos variables (mismo valor):
   - **Name:** `VITE_MKV_PROXY_URL`
   - **Name:** `VITE_XTREAM_PROXY_URL`
   - **Value:** `https://streambox-proxy.tu-subdominio.workers.dev` (la URL del Worker de Cloudflare)
   - **Environment:** Selecciona **Production**, **Preview** y **Development**.
4. Haz clic en **Save**.
5. Ve a **Deployments** y haz un **Redeploy** del último despliegue para que tome las variables.

> **Importante:** si actualizas `cloudflare-worker.js` en el repositorio, también debes volver a pegar el código en el dashboard de Cloudflare y pulsar **Save and Deploy**. El Worker no se actualiza solo con `git push`.

---

## PASO 4b: Configurar localmente (para pruebas)

Copia el archivo de ejemplo:

```cmd
copy C:\Users\Mia\Projects\streambox\.env.example C:\Users\Mia\Projects\streambox\.env
```

Edita `.env` y agrega tu URL del Worker:

```
VITE_MKV_PROXY_URL=https://streambox-proxy.tu-subdominio.workers.dev
```

Luego prueba localmente:

```cmd
npm run dev
```

---

## PASO 5: Usar desde iPhone o iPad

1. Abre Safari en tu iPhone/iPad.
2. Ve a la URL de tu despliegue en Vercel (ej: `https://streambox-xxx.vercel.app`).
3. Toca el botón **Compartir** (cuadro con flecha hacia arriba).
4. Desplázate y toca **"Agregar a pantalla de inicio"**.
5. Confirma el nombre (STREAMBOX) y toca **Agregar**.

Ahora tienes el icono de STREAMBOX en tu pantalla de inicio como si fuera una app nativa.

---

## ¿Qué funcionará en iPhone/iPad?

| Formato | Reproducción en iPhone/iPad | Audio/Subtítulos | Notas |
|---------|----------------------------|------------------|-------|
| **MP4** (la mayoría de películas) | ✅ Sí | ✅ Sí | Vía API de Xtream (`get_vod_info`) |
| **HLS / .m3u8** (TV en vivo) | ✅ Sí | ✅ Sí | Safari + Worker que reescribe el playlist |
| **MKV** (algunos episodios/series) | ❌ No | ✅ Sí en PC/Android/TV | Safari no reproduce MKV; la app muestra un aviso y permite copiar el enlace para abrirlo en VLC |
| **AVI** | ❌ No | ❌ No | No se reproduce en Safari |

---

## Solución de problemas

**No se ven las pistas de audio/subtítulos en MKV:**
- Verifica que `VITE_MKV_PROXY_URL` esté configurada en Vercel.
- Confirma que el Worker tiene el código actualizado (soporte de redirecciones y HLS).
- Haz un redeploy en Vercel después de agregar la variable.
- Prueba que el Worker funciona: entra a `https://TU-WORKER.workers.dev/health` y debe responder `{"ok":true,...}`.

**La app no carga en iPhone:**
- Asegúrate de usar HTTPS (Vercel lo da automático).
- Limpia el caché de Safari o prueba en modo incógnito.

**Quieres actualizar la app:**
- Haz cambios en el código, sube a GitHub (`git push`), y Vercel despliega automáticamente.

---

## Archivos creados/modificados en este proyecto

| Archivo | Propósito |
|---------|-----------|
| `cloudflare-worker.js` | Código del Worker de Cloudflare (copiar y pegar en su dashboard) |
| `vercel.json` | Configuración de despliegue para Vercel |
| `.env.example` | Plantilla de variables de entorno |
| `.env` | Variables locales (no subir a GitHub) |
| `src/player/engine/PlayerEngine.ts` | Modificado: usa el proxy para MKV |
| `DEPLOY_GUIDE.md` | Esta guía |
