package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatContraparte {
    @SerializedName("id_usuario")
    public int idUsuario;

    @SerializedName("nombre_completo")
    public String nombreCompleto;

    @SerializedName("foto_perfil")
    public String fotoPerfil;
}
