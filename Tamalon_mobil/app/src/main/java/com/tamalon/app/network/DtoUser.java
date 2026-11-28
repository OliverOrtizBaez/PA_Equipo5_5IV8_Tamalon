package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class DtoUser {
    @SerializedName("id_usuario")
    public int idUsuario;

    @SerializedName("nombre")
    public String nombre;

    @SerializedName("apellidos")
    public String apellidos;

    @SerializedName("nombre_completo")
    public String nombreCompleto;

    @SerializedName("correo")
    public String correo;

    @SerializedName("telefono")
    public String telefono;

    @SerializedName("foto_perfil")
    public String fotoPerfil;

    @SerializedName("rol")
    public String rol;

    @SerializedName("tipo")
    public String tipo;

    @SerializedName("plan")
    public String plan;

    @SerializedName("estado_cuenta")
    public String estadoCuenta;

    @SerializedName("zona_horaria")
    public String zonaHoraria;

    @SerializedName("id_tipo_vendedor")
    public int idTipoVendedor;

    @SerializedName("notif_favoritos")
    public boolean notifFavoritos;
}
