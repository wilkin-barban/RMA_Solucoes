import java.io.File
import java.net.URI
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

// Single source of truth for the released Android version (shared by APK and BuildConfig).
val appVersionName = "1.2.12"
val appVersionCode = 18

// The API base URL is build configuration, never a constant buried in code:
// -PapiBaseUrl=... or the RMA_API_BASE_URL environment variable wins; the
// default is production. Debug builds may point at a local backend through
// the same knob (for example -PapiBaseUrl=http://10.0.2.2:3333/ from the
// emulator). The value must be an absolute http(s) URL with a trailing slash,
// which is what Retrofit requires.
val declaredApiBaseUrl: String =
    (project.findProperty("apiBaseUrl") as String?)?.takeIf { it.isNotBlank() }
        ?: System.getenv("RMA_API_BASE_URL")?.takeIf { it.isNotBlank() }
        ?: "https://rmasolucoes.duckdns.org/"

require(declaredApiBaseUrl.endsWith("/")) {
    "apiBaseUrl must end with a trailing slash, but got '$declaredApiBaseUrl'."
}
require(runCatching { URI(declaredApiBaseUrl) }.getOrNull()?.let {
    (it.scheme == "https" || it.scheme == "http") && !it.host.isNullOrBlank()
} == true) {
    "apiBaseUrl must be an absolute http(s) URL with a host, but got '$declaredApiBaseUrl'."
}

// Release signing lives OUTSIDE the repo. The keystore and its passphrase
// stay on the build machine in ~/.android-keystores/ (see the project log in
// odd/tasks/central-noturna-android-app-plan.md); the properties file there
// only carries the keystore path, the alias and the path of the 0600
// passphrase file - never a secret value in this repo. When that properties
// file is absent (CI, other machines), the release build type simply stays
// unsigned, exactly as it behaved before the 1.0.0 release.
val releaseSigningPropsFile =
    File(System.getProperty("user.home"), ".android-keystores/central-noturna-signing.properties")
val releaseSigningProps = Properties().apply {
    if (releaseSigningPropsFile.isFile) {
        releaseSigningPropsFile.inputStream().use { load(it) }
    }
}
val releasePassphrase: String? =
    releaseSigningProps.getProperty("passphraseFile")
        ?.let { File(it) }
        ?.takeIf { it.isFile }
        ?.readText()
        ?.trim()
        ?.takeIf { it.isNotBlank() }
val releaseSigningReady: Boolean =
    releasePassphrase != null &&
        releaseSigningProps.getProperty("storeFile")?.let { File(it).isFile } == true &&
        !releaseSigningProps.getProperty("keyAlias").isNullOrBlank()

android {
    namespace = "com.rmasolucoes.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.rmasolucoes.app"
        minSdk = 26
        targetSdk = 34
        // versionCode only ever grows and is the number
        // GET /api/app/latest-release compares against (Fase 0.4);
        // versionName is what the operator reads. Sequence so far:
        // 1 = 0.1.0 (first builds), 2 = 0.2.0 (test release exercised in the
        // disposable backend during Fase 1), 3 = 1.0.0 (first published
        // release, signed with the Central Noturna release key),
        // 4 = 1.1.0 (Fase 2 parity release),
        // 5 = 1.1.1 (button affordance: shared client selector, visible borders, tonal card actions),
        // 6 = 1.2.0 (organización y flujo: asistentes de creación desde el FAB de Inicio, selector de clientes con peek, contrato único siempre visible, Fechamento reorganizado y Mais reorganizado),
        // 7 = 1.2.1 (gates del flujo de Fechamento H-01 a H-05: facturar y registrar pago bloqueados con el motivo visible cuando falta la fatura externa o está por debajo del total; fatura conservada al reabrir mostrada con aviso de divergencia),
        // 8 = 1.2.2 (chips de formulario y filtros con la especificación Clara de affordance (F-02): mismo contraste que los selectores de cliente; F-01 cerrado por verificación, sin cambios),
        // 9 = 1.2.3 (remediación ronda 2: FAB de Lançamentos siempre visible — con mes cerrado abre el asistente con el mes no elegible —, FAB en la ficha del cliente con Novo contrato y Novo equipamento, sesión Android sin tope absoluto de 8 h (refresh rotativo de 30 días; la web conserva su tope) y botones corregidos: chips de Categoria/Tipo sin partir palabras y acciones del Histórico a ancho completo).
        // 10 = 1.2.4 (desglose de piezas en Lançamentos: línea de composición junto al total del mes — Visitas · Peças, con la cuota delante en Mensal fixo/Abono — y anotación «+ Peças» en la tarjeta de la visita que lleva la pieza; la cuenta del mes cuadra a la vista: Total = Cuota + Visitas + Peças).
        // 11 = 1.2.5 (errores emergentes: los errores de guardado y de acción que quedaban como tarjeta fuera de vista — formularios de Contratos, cliente y su asistente, los tres de Fechamento, el asistente de fechamento, el paso 3 del asistente de visita y los errores de acción en listas largas, más los avisos de Conta y Parâmetros — pasan a ventana emergente con el patrón de Histórico: título, causa y corrección, botón único «Entendi» y fondo degradado; los errores en línea bajo el campo no cambian).
        // 12 = 1.2.6 (la fatura externa se identifica como «Fatura externa da Receita Federal» en el título del formulario, la tarjeta del fechamento y la etiqueta del Histórico, espejo del renombre web del PR #109; y «Salvar fatura» queda deshabilitado mientras el borrador coincide con la fatura registrada — número, total por valor, emisión y vencimiento — y se habilita al primer cambio real, la pieza 1 del PR #109 en versión Kotlin).
        // 13 = 1.2.7 (cierre del programa de remediación de la auditoría Android de diciembre de 2026: contraste y accesibilidad, limpieza de sesión y notificaciones privadas, espera real ante el bloqueo 429, gate biométrico corregido, duplicado de equipo en línea, confirmación de fecha futura, textos y fuso del operador, mostrar/ocultar contraseña y anexos de visita).
        // 14 = 1.2.8 (micro-pase post-1.2.7: al cerrar sesión se borran también la última foto de anexo y el PDF de fechamento que sobrevivían en la caché temporal; ajustes de colores y contraste, del «Resumo do mês» y de equipos; y mensaje claro al borrar una visita con anexos, que el servidor ahora rechaza con entry_has_attachments).
        // 15 = 1.2.9 (release publicada que corrige la deriva 1.2.8/14; la versión vive en appVersionName/appVersionCode).
        // 16 = 1.2.10 (remediación visual de la auditoría Android AV-01 a AV-08 y liberación del FAB con CreateFabHost; misma API de producción y sin cambios de reglas de negocio).
        // 17 = 1.2.11 (el mes sigue al contrato en Lançamentos y Fechamento al cambiar de contrato o de cliente, espejo del arreglo web del PR #170; y gráfico «Evolução do cliente» con total del mes, desglose por contrato y total del período en la ficha del cliente, espejo del Modelo B web del PR #174; misma API de producción y sin cambios de reglas de negocio).
        // 18 = 1.2.12 (detalle enriquecido de la «Evolução do cliente» en la ficha del cliente, porte del PR #178 y espejo del PR web #176: composición por contrato desplegable — cuota, visitas clasificadas y piezas con su identidad contra el total —, línea de fatura con su propio valor y pago con fecha e importe (paidAmountCents), y «Ver as visitas do mês» por contrato; misma API de producción y sin cambios de reglas de negocio).
        versionCode = appVersionCode
        versionName = appVersionName

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "API_BASE_URL", "\"$declaredApiBaseUrl\"")
        buildConfigField("String", "APP_VERSION_NAME", "\"$appVersionName\"")
        buildConfigField("int", "APP_VERSION_CODE", "$appVersionCode")
    }

    signingConfigs {
        if (releaseSigningReady) {
            create("release") {
                storeFile = File(releaseSigningProps.getProperty("storeFile"))
                storePassword = releasePassphrase
                keyAlias = releaseSigningProps.getProperty("keyAlias")
                keyPassword = releasePassphrase
            }
        }
    }

    buildTypes {
        release {
            if (releaseSigningReady) {
                signingConfig = signingConfigs.getByName("release")
            }
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    lint {
        // Version-freshness checks are noise for this project: every
        // dependency is pinned in the version catalog and upgrades are
        // deliberate, release-scoped changes (the JS side of the repo gates
        // on `npm audit`, not on "a newer version exists"). Disabling them
        // keeps the lint report readable: what remains is real signal.
        disable += "GradleDependency"
        disable += "AndroidGradlePluginVersion"
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.androidx.hilt.navigation.compose)

    implementation(libs.retrofit)
    implementation(libs.retrofit.kotlinx.serialization)
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    implementation(libs.androidx.datastore.preferences)
    implementation(libs.androidx.biometric)

    // Peças photos (Fase 1, increment 4): in-app camera, the system photo
    // picker needs no library, and WorkManager drains the upload queue.
    implementation(libs.androidx.camera.core)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.view)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.exifinterface)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)

    // Instrumented tests (Fase 5, B-A8): the bounded CI set — sign-in gate,
    // app lock and the universal create button — under src/androidTest.
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.ext.junit)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
