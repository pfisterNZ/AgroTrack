// server.js
// Servidor HTTP minimal para la Actividad Obligatoria 1 - AgroTrack
// Usa módulos nativos: http, fs, fs/promises, path, url

const http = require('http')
const fs = require('fs')
const fsp = require('fs').promises
const path = require('path')
const { URL } = require('url')

// --- CONFIG ---
const PORT = process.env.PORT || 8888
const PUBLIC_DIR = path.join(__dirname, 'public')
const DATA_DIR = path.join(__dirname, 'data')
const CONSULTAS_FILE = path.join(DATA_DIR, 'consultas.txt')

// --- Inicializar carpetas necesarias de forma asíncrona ---
async function ensureFolders() {
  try {
    await fsp.mkdir(PUBLIC_DIR, { recursive: true })
    await fsp.mkdir(DATA_DIR, { recursive: true })
    // No versionar consultas.txt. Si no existe, no importa; lo crearemos al escribir.
  } catch (err) {
    console.error('Error creando carpetas iniciales:', err)
    process.exit(1)
  }
}

// --- MIMEs básicos ---
function getMime(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  const map = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
  }
  return map[ext] || 'application/octet-stream'
}

// --- Helpers para respuestas de error ---
function send404(res, reqUrl = '/') {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<html><body>
    <h1>404 - No encontrado</h1>
    <p>La ruta <strong>${reqUrl}</strong> no existe.</p>
    <p><a href="/">Volver al inicio</a></p>
  </body></html>`)
}

function send500(res, err) {
  console.error('500 ->', err)
  res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<html><body>
    <h1>500 - Error interno del servidor</h1>
    <p>Ocurrió un error en el servidor.</p>
    <p><a href="/">Volver al inicio</a></p>
  </body></html>`)
}

// --- Servir archivos estáticos (public/) ---
async function serveStatic(req, res, filePath) {
  try {
    const absPath = path.join(PUBLIC_DIR, filePath)
    // Seguridad: evitar escapes fuera de PUBLIC_DIR
    if (!absPath.startsWith(PUBLIC_DIR)) {
      send404(res, req.url)
      return
    }
    const stat = await fsp.stat(absPath).catch(() => null)
    if (!stat || !stat.isFile()) {
      send404(res, req.url)
      return
    }
    const mime = getMime(absPath)
    res.writeHead(200, { 'Content-Type': mime })
    const stream = fs.createReadStream(absPath)
    stream.pipe(res)
    stream.on('error', (err) => send500(res, err))
  } catch (err) {
    send500(res, err)
  }
}

// --- Parsear cuerpo de request (urlencoded) usando URLSearchParams ---
function readBodyAsText(req) {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', chunk => { body += chunk.toString() })
    req.on('end', () => resolve(body))
    req.on('error', err => reject(err))
  })
}

// --- RUTEADOR ---
async function handleRequest(req, res) {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host}`)
    const pathname = parsedUrl.pathname

    // 1) Servir archivos estáticos: /, /index.html, /productos.html, /contacto.html, /login.html, etc.
    if (req.method === 'GET' && (pathname === '/' || pathname.endsWith('.html') || pathname.startsWith('/estilos') || pathname.startsWith('/public'))) {
      let fileToServe = pathname === '/' ? '/index.html' : pathname
      // quitar slash inicial
      if (fileToServe.startsWith('/')) fileToServe = fileToServe.slice(1)
      await serveStatic(req, res, fileToServe)
      return
    }

    // Rutas específicas: login, auth, contacto
    // GET /login -> mostrar login.html (ya cubierto por static si existe)
    // POST /auth/recuperar -> procesar login demo
    if (req.method === 'POST' && pathname === '/auth/recuperar') {
      const bodyText = await readBodyAsText(req)
      const params = new URLSearchParams(bodyText)
      const usuario = params.get('usuario') || '(sin usuario)'
      const clave = params.get('clave') || '(sin clave)'
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<html><body>
        <h1>Login demo recibido</h1>
        <p>Usuario: <strong>${escapeHtml(usuario)}</strong></p>
        <p>Clave: <strong>${escapeHtml(clave)}</strong></p>
        <p><a href="/login.html">Volver</a></p>
      </body></html>`)
      return
    }

    // Contacto: GET /contacto -> contacto.html (static)
    // POST /contacto/cargar -> guardar consulta
    if (req.method === 'POST' && pathname === '/contacto/cargar') {
      const bodyText = await readBodyAsText(req)
      const params = new URLSearchParams(bodyText)
      const nombre = params.get('nombre') || '(sin nombre)'
      const email = params.get('email') || '(sin email)'
      const mensaje = params.get('mensaje') || '(sin mensaje)'

      const now = new Date()
      const timestamp = `${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`
      const entry = [
        '-------------------------',
        `Fecha: ${timestamp}`,
        `Nombre: ${nombre}`,
        `Email: ${email}`,
        `Mensaje: ${mensaje}`,
        '-------------------------',
        '\n'
      ].join('\n')

      // Append asíncrono; si no existe el archivo, se crea
      await fsp.appendFile(CONSULTAS_FILE, entry, 'utf8')

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<html><body>
        <h1>Gracias ${escapeHtml(nombre)}</h1>
        <p>Tu consulta fue guardada correctamente.</p>
        <p><a href="/contacto.html">Volver al formulario</a> | <a href="/contacto/listar">Ver todas las consultas</a></p>
      </body></html>`)
      return
    }

    // GET /contacto/listar -> leer archivo y mostrar el contenido
    if (req.method === 'GET' && pathname === '/contacto/listar') {
      const exists = await fsp.stat(CONSULTAS_FILE).catch(() => null)
      if (!exists) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<html><body>
          <h1>Consultas</h1>
          <p>Aún no hay consultas.</p>
          <p><a href="/">Volver</a></p>
        </body></html>`)
        return
      }
      const content = await fsp.readFile(CONSULTAS_FILE, 'utf8')
      const safe = escapeHtml(content)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<html><body>
        <h1>Listado de consultas</h1>
        <pre>${safe}</pre>
        <p><a href="/">Volver</a></p>
      </body></html>`)
      return
    }

    // Si llegamos acá, ruta no encontrada
    send404(res, pathname)
  } catch (err) {
    send500(res, err)
  }
}

// --- Utilidades pequeñas ---
function pad2(n) { return (n < 10 ? '0' + n : '' + n) }
function escapeHtml(str) {
  if (typeof str !== 'string') return str
  return str
    .replace(/&/g, '&amp;')
    .replace(/>/g, '&gt;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// --- Arranque ---
async function start() {
  await ensureFolders()
  const server = http.createServer(handleRequest)
  server.listen(PORT, () => {
    console.log(`Servidor AgroTrack -> http://localhost:${PORT}/`)
    console.log(`Directorio público: ${PUBLIC_DIR}`)
    console.log(`Archivo de consultas: ${CONSULTAS_FILE} (no versionar en git)`)
  })
}

start()
