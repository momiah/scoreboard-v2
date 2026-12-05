import React from "react";
import { TouchableOpacity } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

type GamePlayerSearchProps = {
  player: string;
  secondPlayer: string;
  onChangePlayer: (text: string) => void;
  onChangeSecondPlayer: (text: string) => void;
  shownCount: number;
  totalCount: number;
};

const SearchField = ({
  testID,
  icon,
  placeholder,
  value,
  onChangeText,
  editable = true,
}: {
  testID: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  editable?: boolean;
}) => (
  <FieldRow style={{ opacity: editable ? 1 : 0.5 }}>
    <Ionicons name={icon} size={16} color="#888" />
    <FieldInput
      testID={testID}
      placeholder={placeholder}
      placeholderTextColor="#666"
      value={value}
      onChangeText={onChangeText}
      editable={editable}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="search"
    />
    {value.length > 0 && (
      <TouchableOpacity
        testID={`${testID}-clear`}
        onPress={() => onChangeText("")}
        hitSlop={8}
      >
        <Ionicons name="close-circle" size={18} color="#888" />
      </TouchableOpacity>
    )}
  </FieldRow>
);

const GamePlayerSearch = ({
  player,
  secondPlayer,
  onChangePlayer,
  onChangeSecondPlayer,
  shownCount,
  totalCount,
}: GamePlayerSearchProps) => {
  const searching = player.trim() !== "" || secondPlayer.trim() !== "";

  const handleChangePlayer = (text: string) => {
    if (text === "" && secondPlayer !== "") {
      onChangePlayer(secondPlayer);
      onChangeSecondPlayer("");
      return;
    }
    onChangePlayer(text);
  };

  return (
    <Container>
      <FieldsRow>
        <SearchField
          testID="bulk-player-search"
          icon="search"
          placeholder="Search player"
          value={player}
          onChangeText={handleChangePlayer}
        />
        <SearchField
          testID="bulk-player-search-second"
          icon="people-outline"
          placeholder="With or against"
          value={secondPlayer}
          onChangeText={onChangeSecondPlayer}
          editable={player.trim() !== ""}
        />
      </FieldsRow>
      {searching && (
        <CountText testID="bulk-player-search-count">
          {`Showing ${shownCount} of ${totalCount} ${totalCount === 1 ? "game" : "games"}`}
        </CountText>
      )}
    </Container>
  );
};

const Container = styled.View({
  gap: 8,
  marginBottom: 12,
});

const FieldsRow = styled.View({
  flexDirection: "row",
  gap: 8,
});

const FieldRow = styled.View({
  flex: 1,
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  backgroundColor: "rgba(255, 255, 255, 0.06)",
  borderWidth: 1,
  borderColor: "rgb(9, 33, 62)",
  borderRadius: 8,
  paddingHorizontal: 10,
});

const FieldInput = styled.TextInput({
  flex: 1,
  minWidth: 0,
  color: "white",
  fontSize: 14,
  paddingVertical: 10,
});

const CountText = styled.Text({
  color: "#888",
  fontSize: 12,
});

export default GamePlayerSearch;
