import java.net.URI

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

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

android {
    namespace = "com.rmasolucoes.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.rmasolucoes.app"
        minSdk = 26
        targetSdk = 34
        // First Android build of Central Noturna. versionCode only ever grows
        // and is the number GET /api/app/latest-release compares against
        // (Fase 0.4); versionName is what the operator reads.
        versionCode = 1
        versionName = "0.1.0"

        buildConfigField("String", "API_BASE_URL", "\"$declaredApiBaseUrl\"")
        buildConfigField("String", "APP_VERSION_NAME", "\"0.1.0\"")
        buildConfigField("int", "APP_VERSION_CODE", "1")
    }

    buildTypes {
        release {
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
}
