import React, { useEffect, useMemo, useState } from "react";
import { Modal, TouchableOpacity, TouchableWithoutFeedback } from "react-native";
import styled from "styled-components/native";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { GENDER_TYPE, LADDER_TYPE } from "@shared";
import {
  CitySelector,
  CountrySelector,
  type LocationOption,
} from "../Modals/CountryCitySelectionModal";
import {
  EMPTY_LADDER_LIST_FILTERS,
  LADDER_LIST_STATUS,
  LADDER_LIST_STATUS_LABELS,
  getLadderCityOptions,
  getLadderCountryOptions,
  getLadderLocationLabel,
  type LadderListFilters,
  type LadderListItem,
} from "../../helpers/ladderListFilters";

const ANY_COUNTRY: LocationOption = { key: "", value: "Any country" };
const ALL_CITIES: LocationOption = { key: "", value: "All cities" };

interface LadderListFilterModalProps {
  visible: boolean;
  onClose: () => void;
  filters: LadderListFilters;
  onApply: (filters: LadderListFilters) => void;
  /** Every ladder and pre-registration on the list: the location options come from these. */
  items: LadderListItem[];
  /** How many ladders in the open tab the given filters would show. */
  countMatches: (filters: LadderListFilters) => number;
}

interface ChipGroupProps<T extends string> {
  name: string;
  options: { value: T; label: string }[];
  selected: T | null;
  onChange: (value: T | null) => void;
}

const ChipGroup = <T extends string>({
  name,
  options,
  selected,
  onChange,
}: ChipGroupProps<T>) => (
  <ChipRow>
    {options.map(({ value, label }) => (
      <FilterChip
        key={value}
        testID={`ladder-filter-${name}-${value}`}
        accessibilityRole="button"
        accessibilityState={{ selected: selected === value }}
        selected={selected === value}
        onPress={() => onChange(selected === value ? null : value)}
      >
        <FilterChipText selected={selected === value}>{label}</FilterChipText>
      </FilterChip>
    ))}
  </ChipRow>
);

const STATUS_OPTIONS = Object.values(LADDER_LIST_STATUS).map((value) => ({
  value,
  label: LADDER_LIST_STATUS_LABELS[value],
}));
const FORMAT_OPTIONS = Object.values(LADDER_TYPE).map((value) => ({
  value,
  label: value,
}));
const GENDER_OPTIONS = Object.values(GENDER_TYPE).map((value) => ({
  value,
  label: value,
}));

const LadderListFilterModal: React.FC<LadderListFilterModalProps> = ({
  visible,
  onClose,
  filters,
  onApply,
  items,
  countMatches,
}) => {
  const [draft, setDraft] = useState<LadderListFilters>(filters);
  const [showCountries, setShowCountries] = useState(false);
  const [pickedCountry, setPickedCountry] = useState<string | null>(null);

  useEffect(() => {
    if (visible) setDraft(filters);
  }, [visible, filters]);

  const countryOptions = useMemo(
    () => [ANY_COUNTRY, ...getLadderCountryOptions(items)],
    [items],
  );
  const cityOptions = useMemo(
    () =>
      pickedCountry
        ? [ALL_CITIES, ...getLadderCityOptions(items, pickedCountry)]
        : [],
    [items, pickedCountry],
  );

  const update = (change: Partial<LadderListFilters>) =>
    setDraft((current) => ({ ...current, ...change }));

  const matchCount = countMatches(draft);
  const locationLabel = getLadderLocationLabel(draft);
  const nothingChosen = Object.values(draft).every((value) => !value);

  const closeLocation = () => {
    setPickedCountry(null);
    setShowCountries(false);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Backdrop>
        <TouchableWithoutFeedback onPress={onClose}>
          <BackdropTap />
        </TouchableWithoutFeedback>
        <Sheet testID="ladder-filters-modal">
          <Header>
            <Title>Filter ladders</Title>
            <TouchableOpacity
              testID="ladder-filters-close"
              accessibilityLabel="Close filters"
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <AntDesign name="close-circle" size={26} color="red" />
            </TouchableOpacity>
          </Header>

          <Label>Status</Label>
          <ChipGroup
            name="status"
            options={STATUS_OPTIONS}
            selected={draft.status}
            onChange={(status) => update({ status })}
          />

          <Label>Location</Label>
          <LocationButton
            testID="ladder-filter-location"
            onPress={() => setShowCountries(true)}
          >
            <LocationText selected={!!locationLabel}>
              {locationLabel ?? "Any country"}
            </LocationText>
            <Ionicons name="chevron-forward" size={16} color="#aaa" />
          </LocationButton>

          <Label>Format</Label>
          <ChipGroup
            name="format"
            options={FORMAT_OPTIONS}
            selected={draft.ladderType}
            onChange={(ladderType) => update({ ladderType })}
          />

          <Label>Gender</Label>
          <ChipGroup
            name="gender"
            options={GENDER_OPTIONS}
            selected={draft.genderType}
            onChange={(genderType) => update({ genderType })}
          />

          <ButtonRow>
            <ApplyButton
              testID="ladder-filters-apply"
              onPress={() => onApply(draft)}
            >
              <ApplyText>
                Show {matchCount} {matchCount === 1 ? "ladder" : "ladders"}
              </ApplyText>
            </ApplyButton>
            <ClearButton
              testID="ladder-filters-clear"
              disabled={nothingChosen}
              onPress={() => setDraft(EMPTY_LADDER_LIST_FILTERS)}
            >
              <ClearText>Clear</ClearText>
              <Ionicons name="refresh" size={20} color="red" />
            </ClearButton>
          </ButtonRow>
        </Sheet>

        <CountrySelector
          visible={showCountries}
          onClose={closeLocation}
          options={countryOptions}
          onSelect={(country) => {
            if (country.key) {
              setPickedCountry(country.key);
              return;
            }
            update({ countryCode: null, city: null });
            closeLocation();
          }}
        >
          <CitySelector
            visible={!!pickedCountry}
            onBack={() => setPickedCountry(null)}
            countryCode={pickedCountry}
            options={cityOptions}
            onSelect={(city) => {
              update({ countryCode: pickedCountry, city: city.key || null });
              closeLocation();
            }}
          />
        </CountrySelector>
      </Backdrop>
    </Modal>
  );
};

export const FilterChip = styled.TouchableOpacity<{ selected: boolean }>(
  ({ selected }: { selected: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: selected ? "rgba(0,162,255,0.3)" : "rgba(255,255,255,0.18)",
    backgroundColor: selected ? "rgba(0,162,255,0.12)" : "transparent",
    paddingVertical: 6,
    paddingHorizontal: 12,
  }),
);

export const FilterChipText = styled.Text<{ selected: boolean }>(
  ({ selected }: { selected: boolean }) => ({
    color: selected ? "white" : "#c9d6e3",
    fontSize: 13,
    fontWeight: "500",
  }),
);

const Backdrop = styled.View({
  flex: 1,
  justifyContent: "flex-end",
  backgroundColor: "rgba(0, 0, 0, 0.55)",
});

const BackdropTap = styled.View({ flex: 1 });

const Sheet = styled.View({
  backgroundColor: "rgba(2, 13, 24, 0.98)",
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  padding: 20,
  paddingBottom: 36,
});

const Header = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: 4,
});

const Title = styled.Text({
  color: "white",
  fontSize: 20,
  fontWeight: "bold",
});

const Label = styled.Text({
  color: "#aaa",
  fontSize: 12,
  marginTop: 16,
  marginBottom: 8,
});

const ChipRow = styled.View({
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 8,
});

const LocationButton = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  padding: 14,
  borderRadius: 8,
  backgroundColor: "rgba(255, 255, 255, 0.05)",
});

const LocationText = styled.Text<{ selected: boolean }>(
  ({ selected }: { selected: boolean }) => ({
    color: selected ? "white" : "#aaa",
    fontSize: 15,
  }),
);

const ButtonRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 15,
  marginTop: 24,
});

const ApplyButton = styled.TouchableOpacity({
  flex: 1,
  alignItems: "center",
  padding: 15,
  borderRadius: 8,
  backgroundColor: "#00A2FF",
});

const ApplyText = styled.Text({
  color: "white",
  fontWeight: "bold",
  fontSize: 16,
});

const ClearButton = styled.TouchableOpacity<{ disabled?: boolean }>(
  ({ disabled }: { disabled?: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    padding: 15,
    opacity: disabled ? 0.5 : 1,
  }),
);

const ClearText = styled.Text({
  color: "red",
  fontSize: 16,
});

export default LadderListFilterModal;
