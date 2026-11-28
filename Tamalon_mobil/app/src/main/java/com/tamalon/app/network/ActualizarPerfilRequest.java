package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ActualizarPerfilRequest {
    @SerializedName("nombre")
    public String nombre;

    @SerializedName("apellidos")
    public String apellidos;

    @SerializedName("telefono")
    public String telefono;

    @SerializedName("foto_perfil")
    public String fotoPerfil;

    @SerializedName("id_tipo_vendedor")
    public Integer idTipoVendedor;

    public ActualizarPerfilRequest(String nombre, String telefono, String fotoPerfil) {
        this.nombre = nombre;
        this.telefono = telefono;
        this.fotoPerfil = fotoPerfil;
    }

    public ActualizarPerfilRequest(String nombre, String apellidos, String telefono, String fotoPerfil, Integer idTipoVendedor) {
        this.nombre = nombre;
        this.apellidos = apellidos;
        this.telefono = telefono;
        this.fotoPerfil = fotoPerfil;
        this.idTipoVendedor = idTipoVendedor;
    }
}
