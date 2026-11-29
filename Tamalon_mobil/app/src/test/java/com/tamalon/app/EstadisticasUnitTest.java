package com.tamalon.app;

import com.google.gson.Gson;
import com.tamalon.app.network.EstadisticasResponse;

import org.junit.Test;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

public class EstadisticasUnitTest {

    @Test
    public void testEstadisticasJsonMapping() {
        String json = "{\n" +
                "  \"recorrido\": {\n" +
                "    \"horas\": 12.5,\n" +
                "    \"km\": 45.2,\n" +
                "    \"por_dia\": [{\"fecha\": \"2025-02-01\", \"horas\": 2.0, \"km\": 7.5}]\n" +
                "  },\n" +
                "  \"visitas\": {\n" +
                "    \"total\": 150,\n" +
                "    \"previo\": 30,\n" +
                "    \"por_hora\": [],\n" +
                "    \"por_dia_semana\": []\n" +
                "  },\n" +
                "  \"favoritos\": {\"total\": 20, \"nuevos\": 5},\n" +
                "  \"top_productos\": [{\"id_producto\": 1, \"nombre\": \"Tamal Oaxaqueño\", \"vistas\": 45}],\n" +
                "  \"sin_vistas\": [{\"id_producto\": 2, \"nombre\": \"Tamal Dulce\"}]\n" +
                "}";

        Gson gson = new Gson();
        EstadisticasResponse response = gson.fromJson(json, EstadisticasResponse.class);

        assertNotNull(response);
        assertNotNull(response.recorrido);
        assertEquals(12.5, response.recorrido.horas, 0.001);
        assertEquals(45.2, response.recorrido.km, 0.001);
        assertEquals(1, response.recorrido.porDia.size());
        assertEquals("2025-02-01", response.recorrido.porDia.get(0).fecha);

        assertNotNull(response.visitas);
        assertEquals(150, response.visitas.total);
        assertEquals(30, response.visitas.previo);

        assertNotNull(response.favoritos);
        assertEquals(20, response.favoritos.total);
        assertEquals(5, response.favoritos.nuevos);

        assertNotNull(response.topProductos);
        assertEquals(1, response.topProductos.size());
        assertEquals("Tamal Oaxaqueño", response.topProductos.get(0).nombre);
        assertEquals(45, response.topProductos.get(0).vistas);

        assertNotNull(response.sinVistas);
        assertEquals(1, response.sinVistas.size());
        assertEquals("Tamal Dulce", response.sinVistas.get(0).nombre);
    }

    @Test
    public void testDateRangeCalculation() {
        int[] ranges = {7, 30, 90};
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);

        for (int days : ranges) {
            Calendar cal = Calendar.getInstance();
            String hasta = sdf.format(cal.getTime());
            cal.add(Calendar.DAY_OF_YEAR, -days);
            String desde = sdf.format(cal.getTime());

            assertNotNull(desde);
            assertNotNull(hasta);
            assertEquals(10, desde.length());
            assertEquals(10, hasta.length());
        }
    }
}
