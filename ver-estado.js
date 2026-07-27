import fs from "fs"
import dotenv from "dotenv"

dotenv.config()

console.log("\n" + "=".repeat(60))
console.log("📊 ESTADO ACTUAL DEL BOT DE LEADS")
console.log("=".repeat(60))

// 1. Ver estado de vendedores
console.log("\n👥 ESTADO DE VENDEDORES:")
if (fs.existsSync("sellers-state.json")) {
    const state = JSON.parse(fs.readFileSync("sellers-state.json", "utf8"))
    state.forEach((s, i) => {
        const icon = s.active ? "✅" : "❌"
        console.log(`   ${i + 1}. ${icon} ${s.name.padEnd(20)} - ${s.active ? "ACTIVO" : "INACTIVO"}`)
    })
} else {
    console.log("   ⚠️ No hay archivo de estado guardado")
    console.log("   📋 Estado por defecto (todos activos):")
    const sellers = [
        "Vilma",
        "Cinthya",
        "Magaly",
        "Laura",
        "Carlos",
        "Vidal",
        "Juan Marroquín"
    ]
    sellers.forEach((s, i) => {
        console.log(`   ${i + 1}. ✅ ${s.padEnd(20)} - ACTIVO`)
    })
}

// 2. Ver IDs de Google Sheets
console.log("\n📊 IDS DE GOOGLE SHEETS CONFIGURADOS:")
const sheetsConfig = {
    "Hoja Maestra": process.env.MASTER_SHEET_ID,
    "Vilma": process.env.SELLER_VILMA_SHEET_ID,
    "Cinthya": process.env.SELLER_CINTHYA_SHEET_ID,
    "Magaly": process.env.SELLER_MAGALY_SHEET_ID,
    "Laura": process.env.SELLER_LAURA_SHEET_ID,
    "Carlos": process.env.SELLER_CARLOS_SHEET_ID,
    "Vidal": process.env.SELLER_VIDAL_SHEET_ID,
    "Juan Marroquín": process.env.SELLER_JUAN_SHEET_ID
}

Object.entries(sheetsConfig).forEach(([name, id]) => {
    const icon = id ? "✅" : "❌"
    const value = id ? `${id.substring(0, 15)}...` : "NO CONFIGURADO"
    console.log(`   ${icon} ${name.padEnd(20)} → ${value}`)
})

// 3. Ver estado de autenticación
console.log("\n🔐 ESTADO DE AUTENTICACIÓN:")
if (fs.existsSync("auth")) {
    const authFiles = fs.readdirSync("auth")
    console.log(`   ✅ Carpeta 'auth' existe (${authFiles.length} archivos)`)
    if (fs.existsSync("auth/creds.json")) {
        console.log("   ✅ Credenciales de WhatsApp guardadas")
        console.log("   ℹ️  El bot debería conectarse automáticamente")
    } else {
        console.log("   ⚠️ No hay credenciales guardadas")
        console.log("   ℹ️  Necesitas escanear el código QR")
    }
} else {
    console.log("   ⚠️ No hay carpeta 'auth'")
    console.log("   ℹ️  Primera ejecución - necesitas escanear QR")
}

// 4. Ver archivos importantes
console.log("\n📁 ARCHIVOS DEL PROYECTO:")
const importantFiles = [
    "bot.js",
    "credentials.json",
    "package.json",
    ".env",
    "sellers-state.json",
    "panel.html"
]

importantFiles.forEach(file => {
    const exists = fs.existsSync(file)
    const icon = exists ? "✅" : "❌"
    console.log(`   ${icon} ${file}`)
})

// 5. Recomendaciones
console.log("\n💡 RECOMENDACIONES:")
console.log("   1. Abre el panel: http://localhost:8000")
console.log("   2. Verifica que los vendedores tengan el estado correcto")
console.log("   3. Si Vilma aparece activa, desactívala desde el panel")
console.log("   4. Los cambios se guardarán automáticamente")
console.log("   5. Para ver logs detallados, revisa la terminal donde corre 'node bot.js'")

console.log("\n" + "=".repeat(60))
console.log("✅ Diagnóstico completado")
console.log("=".repeat(60) + "\n")
