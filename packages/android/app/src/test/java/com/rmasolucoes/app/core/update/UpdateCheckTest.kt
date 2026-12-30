package com.rmasolucoes.app.core.update

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.RadarLabels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateCheckTest {

    private fun release(code: Int?, name: String? = "0.2.0") = LatestReleaseDto(
        versionName = name, versionCode = code, notes = "Melhorias no painel.",
    )

    @Test
    fun noReleasePublishedMeansNoCard() {
        assertFalse(UpdateCheck.isNewer(1, LatestReleaseDto()))
        assertFalse(
            UpdateCheck.shouldShowCard(1, LatestReleaseDto(), null, null, nowEpochMs = 1_000),
        )
    }

    @Test
    fun newerReleaseShowsAndSameOrOlderDoesNot() {
        assertTrue(UpdateCheck.isNewer(1, release(2)))
        assertFalse(UpdateCheck.isNewer(2, release(2)))
        assertFalse(UpdateCheck.isNewer(3, release(2)))
    }

    @Test
    fun dismissalHidesForAWeekThenOffersAgain() {
        val dismissedAt = 10_000_000L
        assertFalse(
            UpdateCheck.shouldShowCard(
                1, release(2), dismissedVersionCode = 2,
                dismissedAtEpochMs = dismissedAt,
                nowEpochMs = dismissedAt + UpdateCheck.REMINDER_INTERVAL_MS - 1,
            ),
        )
        assertTrue(
            UpdateCheck.shouldShowCard(
                1, release(2), dismissedVersionCode = 2,
                dismissedAtEpochMs = dismissedAt,
                nowEpochMs = dismissedAt + UpdateCheck.REMINDER_INTERVAL_MS,
            ),
        )
    }

    @Test
    fun dismissalOfAnotherVersionDoesNotHideTheNewOne() {
        assertTrue(
            UpdateCheck.shouldShowCard(
                1, release(3), dismissedVersionCode = 2,
                dismissedAtEpochMs = 10_000_000L, nowEpochMs = 10_000_001L,
            ),
        )
    }
    @Test
    fun `an announced release with a path-like version name is ignored`() {
        assertFalse(UpdateCheck.isNewer(1, release(2, "../evil")))
        assertFalse(UpdateCheck.isNewer(1, release(2, "a/b")))
        assertFalse(UpdateCheck.isNewer(1, release(2, "1.2.9..next")))
        assertTrue(UpdateCheck.isNewer(1, release(2, "1.2.10-rc1")))
    }

}

class BrFormatTest {

    @Test
    fun formatsCentsAsPtBrCurrency() {
        assertEquals("R$ 2.190,00", BrFormat.brl(219_000))
        assertEquals("R$ 1.789,90", BrFormat.brl(178_990))
        assertEquals("R$ 0,00", BrFormat.brl(0))
        assertEquals("R$ 5,05", BrFormat.brl(505))
    }

    @Test
    fun monthNamesAndLabels() {
        assertEquals("dezembro", BrFormat.monthName("2026-12"))
        assertEquals("dezembro de 2026", BrFormat.monthLabel("2026-12"))
    }
}

class RadarLabelsTest {

    @Test
    fun knownCodesUseTheWebWording() {
        assertEquals(
            "Corrigir fatura externa abaixo do total apurado",
            RadarLabels.label("invoice_below_total"),
        )
        assertEquals("Revisar rascunho", RadarLabels.label("review_draft"))
        assertTrue(RadarLabels.isUrgent("invoice_below_total"))
        assertFalse(RadarLabels.isUrgent("review_draft"))
    }

    @Test
    fun unknownCodeFallsBackHonestly() {
        assertEquals(RadarLabels.FALLBACK, RadarLabels.label("some_future_code"))
    }
}
