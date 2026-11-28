package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class PreferenciasRequest {
    @SerializedName("notif_favoritos")
    public boolean notifFavoritos;

    public PreferenciasRequest(boolean notifFavoritos) {
        this.notifFavoritos = notifFavoritos;
    }
}
