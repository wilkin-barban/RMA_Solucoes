package com.rmasolucoes.app.data.inbox

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import com.rmasolucoes.app.core.network.InboxItemDto
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/** DataStore-backed [InboxCacheStore]: the first page as one JSON snapshot. */
class DataStoreInboxCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : InboxCacheStore {

    override suspend fun save(items: List<InboxItemDto>, unreadCount: Int, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_ITEMS] = json.encodeToString(ListSerializer(InboxItemDto.serializer()), items)
            prefs[KEY_UNREAD] = unreadCount
            prefs[KEY_AT] = savedAtEpochMs
        }
    }

    override suspend fun load(): CachedInbox? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_ITEMS] ?: return null
        val at = prefs[KEY_AT] ?: return null
        val items = runCatching {
            json.decodeFromString(ListSerializer(InboxItemDto.serializer()), raw)
        }.getOrNull() ?: return null
        return CachedInbox(items, prefs[KEY_UNREAD] ?: 0, at)
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_ITEMS)
            prefs.remove(KEY_UNREAD)
            prefs.remove(KEY_AT)
        }
    }

    private companion object {
        val KEY_ITEMS = stringPreferencesKey("inbox_first_page")
        val KEY_UNREAD = intPreferencesKey("inbox_unread_count")
        val KEY_AT = longPreferencesKey("inbox_saved_at")
    }
}

/** Which notice ids already became system notifications (dedupe memory). */
interface NotificationSeenStore {
    suspend fun notifiedIds(): Set<String>
    suspend fun saveNotifiedIds(ids: Set<String>)
    suspend fun clear()
}

class DataStoreNotificationSeenStore(
    private val dataStore: DataStore<Preferences>,
) : NotificationSeenStore {

    override suspend fun notifiedIds(): Set<String> =
        dataStore.data.first()[KEY_IDS] ?: emptySet()

    override suspend fun saveNotifiedIds(ids: Set<String>) {
        dataStore.edit { prefs -> prefs[KEY_IDS] = ids }
    }

    override suspend fun clear() {
        dataStore.edit { prefs -> prefs.remove(KEY_IDS) }
    }

    private companion object {
        val KEY_IDS = stringSetPreferencesKey("notified_inbox_ids")
    }
}

/** The POST_NOTIFICATIONS ask happens once, in context, after sign-in. */
interface NotificationPermissionStore {
    suspend fun wasAsked(): Boolean
    suspend fun markAsked()
}

class DataStoreNotificationPermissionStore(
    private val dataStore: DataStore<Preferences>,
) : NotificationPermissionStore {

    override suspend fun wasAsked(): Boolean =
        dataStore.data.first()[KEY_ASKED] ?: false

    override suspend fun markAsked() {
        dataStore.edit { prefs -> prefs[KEY_ASKED] = true }
    }

    private companion object {
        val KEY_ASKED = androidx.datastore.preferences.core.booleanPreferencesKey(
            "notification_permission_asked",
        )
    }
}
