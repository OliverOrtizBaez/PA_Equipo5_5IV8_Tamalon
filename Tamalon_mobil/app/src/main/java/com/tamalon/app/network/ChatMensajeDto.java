package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatMensajeDto {
    @SerializedName("id_mensaje")
    public long idMensaje;

    @SerializedName("id_emisor")
    public int idEmisor;

    @SerializedName("es_mio")
    public boolean esMio;

    @SerializedName("texto")
    public String texto;

    @SerializedName("fecha")
    public String fecha;
}
