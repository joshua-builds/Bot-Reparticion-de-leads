import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, makeCacheableSignalKeyStore } from "@whiskeysockets/baileys"
import express from "express"
import qrcode from "qrcode"
import qrcodeTerminal from "qrcode-terminal"
import { google } from "googleapis"
import dotenv from "dotenv"
import fs from "fs"
import { Server } from "socket.io"
import http from "http"
import pino from "pino"
import path from "path"
import { exec } from "child_process"

dotenv.config()

// ============================================================
// CONFIGURACIÓN DE GOOGLE SHEETS
// ============================================================
let auth
if (process.env.GOOGLE_CREDENTIALS) {
    const credentials = JSON.parse(process.env.GOOGLE_CREDENTIALS)
    auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    })
} else {
    auth = new google.auth.GoogleAuth({
        keyFile: "credentials.json",
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    })
}

const sheets = google.sheets({ version: "v4", auth })
const app = express()
const server = http.createServer(app)
const io = new Server(server)

app.use(express.json())

let qrCodeData = ""
let isConnected = false
let reconnectAttempts = 0
const MAX_RECONNECT_ATTEMPTS = 3
const SELLERS_STATE_FILE = "sellers-state.json"
const CUSTOMER_SELLERS_FILE = "customer-sellers.json"

// ============================================================
// HISTORIAL DE VENDEDORES POR CLIENTE
// ============================================================
function loadCustomerSellers() {
    try {
        if (fs.existsSync(CUSTOMER_SELLERS_FILE)) {
            return JSON.parse(fs.readFileSync(CUSTOMER_SELLERS_FILE, 'utf8'))
        }
    } catch (error) {
        console.log("⚠️ No se pudo cargar historial de clientes, creando nuevo")
    }
    return {}
}

function saveCustomerSellers(data) {
    try {
        fs.writeFileSync(CUSTOMER_SELLERS_FILE, JSON.stringify(data, null, 2))
    } catch (error) {
        console.error("❌ Error guardando historial de clientes:", error.message)
    }
}

let customerSellers = loadCustomerSellers()

// Cargar estado de vendedores desde archivo
function loadSellersState() {
    const defaultSellers = [
        { name: "Vilma", sheetId: process.env.SELLER_VILMA_SHEET_ID, active: true, schedule: "24/7" },
        { name: "Cinthya", sheetId: process.env.SELLER_CINTHYA_SHEET_ID, active: true, schedule: "16:40-21:40" },
        { name: "Magaly", sheetId: process.env.SELLER_MAGALY_SHEET_ID, active: true, schedule: "16:40-21:40" },
        { name: "Laura", sheetId: process.env.SELLER_LAURA_SHEET_ID, active: true, schedule: "16:40-21:40" },
        { name: "Carlos", sheetId: process.env.SELLER_CARLOS_SHEET_ID, active: true, schedule: "24/7" },
        { name: "Vidal", sheetId: process.env.SELLER_VIDAL_SHEET_ID, active: true, schedule: "24/7" },
        { name: "Juan Marroquín", sheetId: process.env.SELLER_JUAN_SHEET_ID, active: true, schedule: "24/7" },
    ]
    
    try {
        if (fs.existsSync(SELLERS_STATE_FILE)) {
            const savedState = JSON.parse(fs.readFileSync(SELLERS_STATE_FILE, 'utf8'))
            console.log("✅ Estado de vendedores cargado desde archivo")
            // Combinar estado guardado con configuración actual
            return defaultSellers.map(s => {
                const saved = savedState.find(ss => ss.name === s.name)
                return saved ? { ...s, active: saved.active } : s
            })
        }
    } catch (error) {
        console.log("⚠️ No se pudo cargar estado de vendedores, usando valores por defecto")
    }
    return defaultSellers
}

// Guardar estado de vendedores
function saveSellersState() {
    try {
        const state = sellers.map(s => ({ name: s.name, active: s.active }))
        fs.writeFileSync(SELLERS_STATE_FILE, JSON.stringify(state, null, 2))
        console.log("💾 Estado de vendedores guardado")
    } catch (error) {
        console.error("❌ Error guardando estado:", error.message)
    }
}

let sellers = loadSellersState()
let roundRobinIndex = 0

function isSellerInSchedule(seller) {
    if (seller.schedule === "24/7") return true
    const now = new Date()
    const peruTime = new Date(now.toLocaleString("en-US", { timeZone: "America/Lima" }))
    const currentHour = peruTime.getHours()
    const currentMinutes = peruTime.getMinutes()
    const currentTime = currentHour + currentMinutes / 60
    const [startStr, endStr] = seller.schedule.split("-")
    const [startHour, startMin] = startStr.split(":").map(Number)
    const [endHour, endMin] = endStr.split(":").map(Number)
    const startTime = startHour + startMin / 60
    const endTime = endHour + endMin / 60
    return currentTime >= startTime && currentTime < endTime
}

app.get("/api/sellers", (req, res) => {
    res.json(sellers.map(s => ({
        name: s.name,
        active: s.active,
        hasSheet: !!s.sheetId,
        schedule: s.schedule,
        isInSchedule: isSellerInSchedule(s)
    })))
})

app.post("/api/sellers/toggle", (req, res) => {
    const { name } = req.body
    const seller = sellers.find(s => s.name === name)
    if (!seller) return res.status(404).json({ error: "No encontrado" })
    seller.active = !seller.active
    saveSellersState() // Guardar estado
    io.emit("seller-status-changed", { name: seller.name, active: seller.active })
    console.log(`🔄 ${seller.name} ahora está: ${seller.active ? 'ACTIVO ✅' : 'INACTIVO ❌'}`)
    res.json({ name: seller.name, active: seller.active })
})

app.post("/api/reset-auth", (req, res) => {
    try {
        if (fs.existsSync("auth")) fs.rmSync("auth", { recursive: true, force: true })
        isConnected = false
        qrCodeData = ""
        reconnectAttempts = 0
        res.json({ success: true, message: "✅ Limpiado" })
        setTimeout(() => process.exit(0), 2000)
    } catch (error) {
        res.status(500).json({ success: false, error: error.message })
    }
})

app.get("/", (req, res) => {
    res.sendFile(path.join(process.cwd(), 'panel.html'));
});

app.get("/panel", (req, res) => {
    res.send(`<!DOCTYPE html>
<html><head><title>Bot WhatsApp - Código QR</title><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:Arial,sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;padding:20px;color:#333}
.container{max-width:1200px;margin:0 auto}
.card{background:#fff;border-radius:15px;padding:30px;margin-bottom:20px;box-shadow:0 10px 30px rgba(0,0,0,0.2)}
h1{text-align:center;color:#667eea;margin-bottom:20px}
.qr-box{background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;padding:40px;border-radius:15px;text-align:center;margin:20px 0}
.qr-container{background:#fff;padding:20px;border-radius:15px;display:inline-block;margin:20px 0}
#qr{min-height:300px;display:flex;align-items:center;justify-content:center}
.instructions{background:#e7f3ff;border-left:5px solid #2196F3;padding:20px;margin:20px 0;border-radius:8px}
.instructions h3{color:#1976D2;margin-bottom:15px}
.instructions ol{margin-left:25px;line-height:2}
.instructions li{margin:10px 0}
.btn{padding:15px 30px;border:none;border-radius:8px;cursor:pointer;font-weight:bold;font-size:1em;transition:all 0.3s;margin:10px 5px}
.btn-danger{background:#dc3545;color:#fff}
.btn-danger:hover{background:#c82333;transform:translateY(-2px);box-shadow:0 4px 12px rgba(220,53,69,0.4)}
.status{padding:15px;margin:15px 0;border-radius:8px;font-weight:bold;text-align:center}
.status.connected{background:#d4edda;color:#155724}
.status.waiting{background:#fff3cd;color:#856404}
.sellers{margin-top:20px}
.seller-item{display:flex;justify-content:space-between;align-items:center;padding:15px;background:#f8f9fa;border-radius:8px;margin:10px 0}
.seller-info{display:flex;flex-direction:column}
.seller-name{font-weight:bold;font-size:1.1em}
.seller-schedule{font-size:0.9em;color:#666;margin-top:5px}
.badge{display:inline-block;padding:4px 10px;border-radius:12px;font-size:0.8em;font-weight:bold;margin-left:10px}
.badge-active{background:#d4edda;color:#155724}
.badge-inactive{background:#f8d7da;color:#721c24}
.btn-toggle{padding:8px 20px;border:none;border-radius:20px;cursor:pointer;font-weight:bold}
.btn-toggle.active{background:#28a745;color:#fff}
.btn-toggle.inactive{background:#dc3545;color:#fff}
</style></head><body>
<div class="container">
<div class="card">
<h1>🤖 Bot WhatsApp - Escanea el QR</h1>
<div id="status" class="status waiting">⏳ Generando código QR...</div>

<div class="qr-box">
<h2>📱 Escanea este código QR</h2>
<div class="qr-container">
<div id="qr">Esperando código QR...</div>
</div>
</div>

<div class="instructions">
<h3>📱 Pasos para vincular:</h3>
<ol>
<li><strong>Abre WhatsApp</strong> en tu celular</li>
<li>Ve a <strong>⚙️ Configuración</strong> → <strong>Dispositivos vinculados</strong></li>
<li>Toca <strong>"Vincular un dispositivo"</strong></li>
<li><strong>Escanea el código QR</strong> que aparece arriba</li>
<li>¡Listo! El bot se conectará automáticamente ✅</li>
</ol>
</div>

<div class="card">
<h2>👥 Vendedores</h2>
<div class="sellers" id="sellers-list">Cargando...</div>
</div>

<div style="text-align:center">
<button class="btn btn-danger" onclick="resetAuth()">🔄 Resetear Autenticación</button>
</div>
</div>
</div>

<script src="/socket.io/socket.io.js"></script>
<script>
const socket = io()
socket.on('qr', (data) => {
    document.getElementById('qr').innerHTML = '<img src="'+data+'" style="max-width:300px">'
    document.getElementById('status').className = 'status waiting'
    document.getElementById('status').textContent = '⏳ Escanea el código QR para conectar'
})
socket.on('connected', () => {
    document.getElementById('status').className = 'status connected'
    document.getElementById('status').textContent = '✅ Conectado y listo para recibir leads'
    document.getElementById('qr').innerHTML = '✅ Bot conectado exitosamente'
})
socket.on('disconnected', () => {
    document.getElementById('status').className = 'status waiting'
    document.getElementById('status').textContent = '⏳ Reconectando...'
})

async function loadSellers() {
    const res = await fetch('/api/sellers')
    const sellers = await res.json()
    const html = sellers.map(s => {
        const inSchedule = s.isInSchedule ? '✅' : '🕐'
        const scheduleText = s.schedule === '24/7' ? '24/7' : s.schedule
        return \`
            <div class="seller-item">
                <div class="seller-info">
                    <span class="seller-name">\${s.name}</span>
                    <span class="seller-schedule">\${inSchedule} \${scheduleText}</span>
                </div>
                <button class="btn-toggle \${s.active?'active':'inactive'}" onclick="toggleSeller('\${s.name}')">
                    \${s.active?'✅ ACTIVO':'❌ INACTIVO'}
                </button>
            </div>
        \`
    }).join('')
    document.getElementById('sellers-list').innerHTML = html
}

async function toggleSeller(name) {
    await fetch('/api/sellers/toggle', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({name})
    })
    loadSellers()
}

async function resetAuth() {
    if (confirm('¿Seguro que quieres resetear la autenticación? Tendrás que escanear el QR nuevamente.')) {
        await fetch('/api/reset-auth', {method: 'POST'})
        alert('✅ Autenticación reseteada. El bot se reiniciará.')
    }
}

loadSellers()
setInterval(loadSellers, 5000)
</script>
</body></html>`)
})

const PORT = process.env.PORT || 8000
server.listen(PORT, '0.0.0.0', () => {
    console.log(`🌐 Panel disponible en: http://0.0.0.0:${PORT}`)
    
    // Abrir navegador automáticamente
    const url = `http://localhost:${PORT}`
    console.log(`🌐 Abriendo navegador automáticamente...`)
    exec(`start ${url}`, (error) => {
        if (error) {
            console.log(`⚠️ Abre manualmente: ${url}`)
        }
    })
})

function normalizePhoneNumber(raw) {
    if (!raw) return null
    
    // Solo extraer números
    let phone = raw.toString().replace(/\D/g, "")
    
    // Si empieza con 51 y tiene 11 dígitos, quitar el 51
    if (phone.startsWith("51") && phone.length >= 11) {
        phone = phone.substring(2)
    }
    
    // Si es muy largo, tomar últimos 9
    if (phone.length > 9) {
        phone = phone.slice(-9)
    }
    
    // Validar mínimo 7 dígitos
    if (phone.length < 7) return null
    
    return phone
}

async function appendRow(sheetId, values) {
    try {
        await sheets.spreadsheets.values.append({
            spreadsheetId: sheetId,
            range: "A:F",
            valueInputOption: "RAW",
            requestBody: { values: [values] }
        })
        return true
    } catch (error) {
        console.error(`❌ Error guardando: ${error.message}`)
        if (error.response) {
            console.error(`      📋 Detalles: ${JSON.stringify(error.response.data)}`)
        }
        return false
    }
}

async function findAssignedSeller(phone) {
    try {
        const response = await sheets.spreadsheets.values.get({
            spreadsheetId: process.env.MASTER_SHEET_ID,
            range: "A:D",
        })
        
        const rows = response.data.values || []
        for (const row of rows) {
            if (row[1] === phone) {
                return row[3] || null
            }
        }
        return null
    } catch (error) {
        console.error(`❌ Error buscando en hoja maestra: ${error.message}`)
        return null
    }
}

function getNextActiveSeller(phone) {
    const active = sellers.filter(s => s.active && s.sheetId && isSellerInSchedule(s))
    console.log(`   👥 Vendedores disponibles: ${active.length}/${sellers.length}`)
    active.forEach(s => console.log(`      - ${s.name} (${s.schedule})`))
    
    if (active.length === 0) return null
    
    // ============================================================
    // LÓGICA DE ASIGNACIÓN CON HISTORIAL
    // ============================================================
    
    // 1. Verificar si este cliente ya tiene vendedores asignados
    const history = customerSellers[phone] || []
    console.log(`   📋 Historial de ${phone}: ${history.length > 0 ? history.join(', ') : 'NUEVO CLIENTE'}`)
    
    if (history.length > 0) {
        // 2. Intentar asignar al MISMO vendedor (el último asignado)
        const lastSeller = sellers.find(s => s.name === history[history.length - 1])
        
        if (lastSeller && lastSeller.active && lastSeller.sheetId && isSellerInSchedule(lastSeller)) {
            console.log(`   ✅ Cliente existente → Mismo vendedor: ${lastSeller.name}`)
            return lastSeller
        } else {
            const reason = !lastSeller ? "no existe" : 
                         !lastSeller.active ? "está inactivo" : 
                         !isSellerInSchedule(lastSeller) ? "fuera de horario" : 
                         "sin sheet configurada"
            console.log(`   ⚠️ Último vendedor (${history[history.length - 1]}) ${reason}`)
            
            // 3. Si ya tiene 2 vendedores, NO asignar más
            if (history.length >= 2) {
                console.log(`   ⛔ Cliente ya tuvo 2 vendedores (${history.join(', ')}) - NO SE ASIGNA OTRO`)
                // Buscar si alguno de los 2 vendedores está disponible
                for (const sellerName of history) {
                    const seller = sellers.find(s => s.name === sellerName)
                    if (seller && seller.active && seller.sheetId && isSellerInSchedule(seller)) {
                        console.log(`   ✅ Reasignando a vendedor previo disponible: ${seller.name}`)
                        return seller
                    }
                }
                console.log(`   ⚠️ Ninguno de los 2 vendedores previos está disponible`)
                return null
            }
            
            // 4. Tiene solo 1 vendedor → Asignar un SEGUNDO vendedor
            console.log(`   🔄 Asignando SEGUNDO vendedor (tiene 1: ${history[0]})`)
            
            // Buscar vendedor que NO esté en el historial
            for (let i = 0; i < sellers.length; i++) {
                const s = sellers[roundRobinIndex]
                roundRobinIndex = (roundRobinIndex + 1) % sellers.length
                
                if (s.active && s.sheetId && isSellerInSchedule(s) && !history.includes(s.name)) {
                    console.log(`   ✅ Segundo vendedor asignado: ${s.name}`)
                    // Guardar el nuevo vendedor en el historial
                    customerSellers[phone] = [...history, s.name]
                    saveCustomerSellers(customerSellers)
                    return s
                }
            }
        }
    } else {
        // 5. Cliente NUEVO → Asignar vendedor por round-robin
        console.log(`   🆕 Cliente nuevo → Asignando primer vendedor`)
        
        let attempts = 0
        while (attempts < sellers.length) {
            const s = sellers[roundRobinIndex]
            roundRobinIndex = (roundRobinIndex + 1) % sellers.length
            
            if (s.active && s.sheetId && isSellerInSchedule(s)) {
                console.log(`   ✅ Primer vendedor asignado: ${s.name}`)
                // Guardar el vendedor en el historial
                customerSellers[phone] = [s.name]
                saveCustomerSellers(customerSellers)
                return s
            }
            attempts++
        }
    }
    
    // 6. Fallback: Devolver el primero disponible
    return active[0]
}

async function startBot() {
    try {
        console.log("\n🚀 INICIANDO BOT CON CÓDIGO QR")
        
        if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
            if (fs.existsSync("auth")) fs.rmSync("auth", { recursive: true, force: true })
            reconnectAttempts = 0
        }
        
        const { version } = await fetchLatestBaileysVersion()
        console.log(`📱 Baileys v${version.join('.')}`)
        
        const { state, saveCreds } = await useMultiFileAuthState("auth")

        const sock = makeWASocket({
            version,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
            },
            logger: pino({ level: 'silent' }),
            browser: ["Bot Leads", "Chrome", "1.0.0"],
            markOnlineOnConnect: false,
            generateHighQualityLinkPreview: true,
        })

        sock.ev.on("connection.update", async (update) => {
            const { connection, lastDisconnect, qr } = update

            if (qr) {
                try {
                    const qrData = await qrcode.toDataURL(qr)
                    qrCodeData = qrData
                    io.emit("qr", qrCodeData)
                    
                    // Mostrar QR en terminal
                    console.log("\n\n📱 ESCÁNEA ESTE CÓDIGO QR CON WHATSAPP:\n")
                    qrcodeTerminal.generate(qr, { small: true })
                    console.log("\n🌐 O también puedes verlo en: http://localhost:8000\n")
                } catch (err) {
                    console.error("❌ Error generando QR:", err.message)
                }
            }

            if (connection === "close") {
                const statusCode = lastDisconnect?.error?.output?.statusCode
                console.log(`\n❌ Desconectado (código: ${statusCode})`)

                if (statusCode === DisconnectReason.loggedOut) {
                    if (fs.existsSync("auth")) fs.rmSync("auth", { recursive: true, force: true })
                    reconnectAttempts = 0
                    setTimeout(startBot, 3000)
                } else {
                    reconnectAttempts++
                    io.emit("disconnected")
                    
                    if (reconnectAttempts >= 3) {
                        console.log("🔄 Limpiando sesión para generar nuevo código QR...")
                        if (fs.existsSync("auth")) fs.rmSync("auth", { recursive: true, force: true })
                        reconnectAttempts = 0
                    }
                    
                    setTimeout(startBot, 5000)
                }
                isConnected = false
            } else if (connection === "open") {
                console.log("\n✅✅✅ CONECTADO A WHATSAPP ✅✅✅")
                console.log(`👥 Vendedores activos: ${sellers.filter(s => s.active && isSellerInSchedule(s)).length}/${sellers.length}`)
                console.log(`🌐 Panel: http://localhost:8000\n`)
                isConnected = true
                reconnectAttempts = 0
                io.emit("connected")
            }
        })

        // ============================================================
        // MANEJO DE MENSAJES - VERSIÓN SIMPLE QUE FUNCIONA
        // ============================================================
        sock.ev.on("messages.upsert", async ({ messages }) => {
            if (!isConnected) {
                console.log(`⚠️ Mensaje recibido pero bot no conectado - IGNORANDO`)
                return
            }

            const msg = messages[0]
            
            console.log(`\n📨 Mensaje recibido de: ${msg.key.remoteJid}`)
            console.log(`   FromMe: ${msg.key.fromMe}`)
            console.log(`   Tipo: ${msg.key.remoteJid?.includes('@s.whatsapp.net') ? 'Chat privado' : msg.key.remoteJid?.includes('@g.us') ? 'Grupo' : 'Otro'}`)
            
            // Solo chats privados (no grupos, no estados, no broadcast)
            if (!msg.key.fromMe && 
                msg.key.remoteJid && 
                msg.key.remoteJid.includes("@s.whatsapp.net")) {
                
                console.log("\n✅ MENSAJE VÁLIDO - PROCESANDO")
                
                // Extraer número
                const rawPhone = msg.key.remoteJid.split("@")[0]
                console.log(`   Número RAW: ${rawPhone}`)
                
                const phone = normalizePhoneNumber(rawPhone)
                
                if (!phone) {
                    console.log(`   ❌ Número inválido después de normalizar: ${rawPhone}`)
                    return
                }
                
                const name = msg.pushName || "Desconocido"
                console.log(`   📱 Número final: ${phone}`)
                console.log(`   👤 Nombre: ${name}`)
                
                // Asignar vendedor (con historial)
                const seller = getNextActiveSeller(phone)
                if (!seller) {
                    console.log(`❌ No hay vendedores disponibles`)
                    return
                }
                
                console.log(`🎯 Asignado a: ${seller.name}`)
                
                // Preparar datos
                const date = new Date().toLocaleDateString("es-PE", {
                    day: "2-digit", 
                    month: "2-digit", 
                    year: "numeric"
                })
                
                try {
                    console.log(`   💾 Guardando en Excel...`)
                    console.log(`      Fecha: ${date}`)
                    console.log(`      Teléfono: ${phone}`)
                    console.log(`      Nombre: ${name}`)
                    console.log(`      Vendedor: ${seller.name}`)
                    
                    // Guardar en hoja MAESTRA
                    const masterSaved = await appendRow(
                        process.env.MASTER_SHEET_ID, 
                        [date, phone, name, seller.name, "WhatsApp"]
                    )
                    console.log(`      📊 Hoja Maestra: ${masterSaved ? '✅ Guardado' : '❌ Error'}`)
                    
                    // Guardar en hoja del VENDEDOR
                    const sellerSaved = await appendRow(
                        seller.sheetId, 
                        [date, phone, name, "WhatsApp", "", "Se contacto WhatsApp"]
                    )
                    console.log(`      📊 Hoja ${seller.name}: ${sellerSaved ? '✅ Guardado' : '❌ Error'}`)
                    
                    console.log(`\n   ✅✅✅ LEAD GUARDADO EXITOSAMENTE ✅✅✅`)
                    
                    // Notificar panel web
                    io.emit("new-lead", {
                        date,
                        phone,
                        name,
                        seller: seller.name,
                        source: "WhatsApp"
                    })
                    
                } catch (error) {
                    console.error(`   ❌ ERROR AL GUARDAR: ${error.message}`)
                    console.error(`   Stack: ${error.stack}`)
                }
            } else {
                console.log(`   ⏭️ Mensaje IGNORADO (${msg.key.fromMe ? 'propio' : msg.key.remoteJid?.includes('@g.us') ? 'grupo' : 'otro tipo'})`)
            }
        })

        sock.ev.on("creds.update", saveCreds)

    } catch (error) {
        console.error("❌ Error:", error)
        setTimeout(startBot, 10000)
    }
}

console.log("\n🤖 BOT DE WHATSAPP CON CÓDIGO QR")
console.log("🌐 Panel: http://localhost:8000")
console.log("📲 Escanea el código QR para conectar\n")

// Manejadores globales de errores para evitar que el proceso termine
process.on('uncaughtException', (error) => {
    console.error('❌ Error no capturado:', error.message)
    console.error('Stack:', error.stack)
    // No terminar el proceso, solo registrar el error
})

process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ Promesa rechazada no manejada:', reason)
    // No terminar el proceso, solo registrar el error
})

startBot()
