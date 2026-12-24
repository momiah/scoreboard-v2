import React, { ReactNode, useState } from "react";
import { Alert, Image, Modal, ScrollView, TouchableOpacity } from "react-native";
import { UserProfile } from "@shared/types";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  useNavigation,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";
import AddClubModal from "./AddClubModal";
import AddLeagueModal from "./AddLeagueModal";
import AddTournamentModal from "./AddTournamentModal";
import { BlurView } from "expo-blur";
import { trophies, medals } from "../../mockImages";
import { AntDesign } from "@expo/vector-icons";

interface AddCompetitionModalProps {
  modalVisible: boolean;
  setModalVisible: React.Dispatch<React.SetStateAction<boolean>>;
  currentUser?: UserProfile;
}

interface OptionProps {
  testID: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
}

const Option = ({ testID, icon, title, subtitle, onPress }: OptionProps) => (
  <OptionRow testID={testID} onPress={onPress}>
    <IconContainer>{icon}</IconContainer>
    <OptionContent>
      <OptionTitle>{title}</OptionTitle>
      <OptionSubtitle>{subtitle}</OptionSubtitle>
    </OptionContent>
    <Ionicons name="chevron-forward" size={24} color="#A9A9A9" />
  </OptionRow>
);

const AddCompetitionModal: React.FC<AddCompetitionModalProps> = ({
  modalVisible,
  setModalVisible,
  currentUser,
}) => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [addClubModalVisible, setAddClubModalVisible] = useState(false);
  const [addLeagueModalVisible, setAddLeagueModalVisible] = useState(false);
  const [addTournamentModalVisible, setAddTournamentModalVisible] =
    useState(false);

  const handleOptionPress = (
    option: "club" | "league" | "tournament" | "game" | "team",
  ) => {
    if (!currentUser) {
      Alert.alert(
        `Cannot open modal 🚫`,
        `You must be logged in to add a ${option}.`,
      );
      return;
    }
    if (option === "club") {
      setAddClubModalVisible(true);
    } else if (option === "league") {
      setAddLeagueModalVisible(true);
    } else if (option === "tournament") {
      setAddTournamentModalVisible(true);
    } else if (option === "team") {
      setModalVisible(false);
      navigation.navigate("CreateTeam");
    }
  };

  const handleJoinLadder = () => {
    setModalVisible(false);
    navigation.navigate("LadderPreRegistrations");
  };

  // Callback to close AddCompetitionModal after successful action
  const handleSuccess = () => {
    setModalVisible(false);
  };

  return (
    <Modal
      animationType="slide"
      transparent={true}
      visible={modalVisible}
      onRequestClose={() => setModalVisible(false)}
    >
      <ModalOverlay>
        <ModalContent>
          <ModalHeader>
            <ModalTitle>Add Competition</ModalTitle>
            <CloseButton onPress={() => setModalVisible(false)}>
              <AntDesign name="close-circle" size={30} color="red" />
            </CloseButton>
          </ModalHeader>

          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Option
              testID="add-competition-club"
              icon={
                <Ionicons
                  name="people-circle-outline"
                  size={32}
                  color="#00A2FF"
                />
              }
              title="Add Club"
              subtitle="Add a Club for your Community where you can create Leagues, Tournaments and see accumulate Player performance"
              onPress={() => handleOptionPress("club")}
            />
            <Option
              testID="add-competition-league"
              icon={
                <Image
                  source={trophies[4]}
                  style={{ width: 32, height: 32 }}
                  resizeMode="contain"
                  tintColor={"#FFA500"}
                />
              }
              title="Add League"
              subtitle="Add an open league where players report scores till an end date"
              onPress={() => handleOptionPress("league")}
            />
            <Option
              testID="add-competition-tournament"
              icon={
                <Image
                  source={medals[4]}
                  style={{ width: 32, height: 32 }}
                  resizeMode="contain"
                />
              }
              title="Add Tournament"
              subtitle="Add a tournament with pre generated games and teams"
              onPress={() => handleOptionPress("tournament")}
            />
            <Option
              testID="add-competition-join-ladder"
              icon={<Ionicons name="podium" size={28} color="#00A2FF" />}
              title="Join a Ladder"
              subtitle="Browse the open ladders and enter one to climb the standings"
              onPress={handleJoinLadder}
            />
            <Option
              testID="add-competition-team"
              icon={<Ionicons name="people" size={30} color="#00A2FF" />}
              title="Create a Team"
              subtitle="Pair up with a partner to form a doubles team you can enter into ladders"
              onPress={() => handleOptionPress("team")}
            />
          </ScrollView>
        </ModalContent>
      </ModalOverlay>

      <AddClubModal
        modalVisible={addClubModalVisible}
        setModalVisible={setAddClubModalVisible}
        onSuccess={handleSuccess}
      />

      {addLeagueModalVisible && (
        <AddLeagueModal
          modalVisible={addLeagueModalVisible}
          setModalVisible={setAddLeagueModalVisible}
          onSuccess={handleSuccess}
        />
      )}

      {addTournamentModalVisible && (
        <AddTournamentModal
          modalVisible={addTournamentModalVisible}
          setModalVisible={setAddTournamentModalVisible}
          onSuccess={handleSuccess}
        />
      )}

    </Modal>
  );
};

const ModalOverlay = styled(BlurView).attrs({
  intensity: 50,
  tint: "dark",
})({
  flex: 1,
  justifyContent: "flex-end",
  backgroundColor: "rgba(2, 13, 24, 0.9)",
});

const ModalContent = styled.View({
  backgroundColor: "rgba(2, 13, 24, 1)",
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  maxHeight: "90%",
  paddingBottom: 40,
});

const ModalHeader = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  padding: 20,
  borderBottomWidth: 1,
  borderBottomColor: "#1a2b3d",
});

const ModalTitle = styled.Text({
  fontSize: 24,
  fontWeight: "bold",
  color: "white",
});

const CloseButton = styled(TouchableOpacity)({
  padding: 5,
});

const OptionRow = styled(TouchableOpacity)({
  flexDirection: "row",
  alignItems: "center",
  backgroundColor: "#0a1929",
  borderRadius: 12,
  padding: 16,
  borderWidth: 1,
  borderColor: "#1a2b3d",
  marginBottom: 15,
});

const IconContainer = styled.View({
  width: 50,
  height: 50,
  borderRadius: 25,
  backgroundColor: "rgba(0, 162, 255, 0.1)",
  justifyContent: "center",
  alignItems: "center",
  marginRight: 15,
});

const OptionContent = styled.View({
  flex: 1,
});

const OptionTitle = styled.Text({
  fontSize: 18,
  fontWeight: "600",
  color: "white",
  marginBottom: 4,
});

const OptionSubtitle = styled.Text({
  fontSize: 14,
  color: "#A9A9A9",
  lineHeight: "20px",
});

export default AddCompetitionModal;
