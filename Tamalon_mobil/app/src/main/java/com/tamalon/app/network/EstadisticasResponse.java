package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class EstadisticasResponse {
    @SerializedName("recorrido")
    public Recorrido recorrido;

    @SerializedName("visitas")
    public Visitas visitas;

    @SerializedName("favoritos")
    public Favoritos favoritos;

    @SerializedName("top_productos")
    public List<TopProducto> topProductos;

    @SerializedName("sin_vistas")
    public List<SinVista> sinVistas;

    // Backward compatibility for BarChartCustomView
    public List<VisitaDia> visitasPorDia;

    public static class Recorrido {
        @SerializedName("horas")
        public double horas;
        @SerializedName("km")
        public double km;
        @SerializedName("por_dia")
        public List<RecorridoDia> porDia;
    }

    public static class RecorridoDia {
        @SerializedName("fecha")
        public String fecha;
        @SerializedName("horas")
        public double horas;
        @SerializedName("km")
        public double km;
    }

    public static class Visitas {
        @SerializedName("total")
        public int total;
        @SerializedName("previo")
        public int previo;
        @SerializedName("por_hora")
        public List<Double> porHora;
        @SerializedName("por_dia_semana")
        public List<Double> porDiaSemana;
    }

    public static class Favoritos {
        @SerializedName("total")
        public int total;
        @SerializedName("nuevos")
        public int nuevos;
    }

    public static class TopProducto {
        @SerializedName("id_producto")
        public int idProducto;
        @SerializedName("nombre")
        public String nombre;
        @SerializedName("vistas")
        public int vistas;
    }

    public static class SinVista {
        @SerializedName("id_producto")
        public int idProducto;
        @SerializedName("nombre")
        public String nombre;
    }

    public static class VisitaDia {
        @SerializedName("fecha")
        public String fecha;
        @SerializedName("visitas")
        public int visitas;
    }
}
