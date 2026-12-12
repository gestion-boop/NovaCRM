// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import { SearchPanel } from "@/immosphera/components/SearchPanel";
import { usePropertyFilters } from "./usePropertyFilters";

type Property = Tables<"immosphera_properties">;

const properties = [
  { id: "exact", title: "Mandat recherché", mandate_number: "251" },
  { id: "surface", title: "Terrain", mandate_number: "42", surface_area: 251, description: "Terrain de 251 m²." },
  { id: "partiel", title: "Autre mandat", mandate_number: "1251" },
  { id: "adresse", title: "Villa 251", mandate_number: null, address: "251 rue des Lilas", description: "Référence 251" },
  { id: "alphanumerique", title: "Maison", mandate_number: "AB-051" },
] as unknown as Property[];

function FiltreEtResultats() {
  const { filters, setFilters, filteredProperties, resetFilters } = usePropertyFilters(properties);
  return (
    <>
      <SearchPanel filters={filters} onChange={setFilters} onReset={resetFilters}
        properties={properties} resultCount={filteredProperties.length}
        isCollapsed={false} onToggleCollapse={() => {}} activeChip="" onChipClick={() => {}} />
      <output data-testid="resultats">{filteredProperties.map((p) => p.id).join(",")}</output>
    </>
  );
}

afterEach(cleanup);

describe("ImmoSphera 360 · recherche par numéro de mandat", () => {
  it("retrouve le vrai mandat 251, pas la superficie, l'adresse ou le numéro 1251", async () => {
    render(<MemoryRouter><FiltreEtResultats /></MemoryRouter>);
    const field = screen.getByRole("textbox", { name: "Numéro de mandat" });
    fireEvent.change(field, { target: { value: " 251 " } });
    await waitFor(() => expect(screen.getByTestId("resultats").textContent).toBe("exact"));
  });

  it("respecte la référence alphanumérique et réaffiche tous les biens après effacement", async () => {
    render(<MemoryRouter><FiltreEtResultats /></MemoryRouter>);
    const field = screen.getByRole("textbox", { name: "Numéro de mandat" });
    fireEvent.change(field, { target: { value: "ab-051" } });
    await waitFor(() => expect(screen.getByTestId("resultats").textContent).toBe("alphanumerique"));
    fireEvent.change(field, { target: { value: "" } });
    await waitFor(() => expect(screen.getByTestId("resultats").textContent)
      .toBe("exact,surface,partiel,adresse,alphanumerique"));
  });
});
