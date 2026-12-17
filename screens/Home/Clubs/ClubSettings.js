import React, { useContext, useState } from "react";
import {
  View,
  StyleSheet,
  Modal,
  Alert,
  ActivityIndicator,
} from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BlurView } from "expo-blur";
import { useNavigation, useRoute } from "@react-navigation/native";
import { UserContext } from "../../../context/UserContext";
import { LeagueContext } from "../../../context/LeagueContext";
import { COLLECTION_NAMES } from "@shared";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../../services/firebase.config";
import StatusBarSpacer from "../../../components/StatusBarSpacer";

const ClubSettings = () => {
  const route = useRoute();
  const { clubId, club } = route.params;
  const { currentUser } = useContext(UserContext);
  const { deleteClub, leaveClub } = useContext(LeagueContext);
  const navigation = useNavigation();
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const isOwner = club?.clubOwner?.userId === currentUser?.userId;
  const isAdmin = (club?.clubAdmins ?? []).some(
    (admin) => admin.userId === currentUser?.userId,
  );

  const menuOptions = [
    { label: "Edit Club", icon: "create-outline", action: "EditClub" },
    {
      label: "Pending Invites",
      icon: "person-add-outline",
      action: "ClubPendingInvites",
    },
    {
      label: "Pending Requests",
      icon: "time-outline",
      action: "ClubPendingRequests",
    },
    {
      label: "Assign Admin",
      icon: "people-outline",
      action: "ClubAssignAdmin",
    },
    {
      label: "Remove Members",
      icon: "person-remove-outline",
      action: "ClubRemoveMembers",
    },
    {
      label: "Delete Club",
      icon: "trash-outline",
      action: "DeleteClub",
      color: "red",
    },
    {
      label: "Leave Club",
      icon: "exit-outline",
      action: "LeaveClub",
      color: "red",
    },
  ];

  const OWNER_ONLY = ["ClubRemoveMembers", "DeleteClub"];
  const ADMIN_ONLY = [
    "EditClub",
    "ClubPendingInvites",
    "ClubPendingRequests",
    "ClubAssignAdmin",
  ];

  const filteredMenuOptions = menuOptions.filter((option) => {
    if (option.action === "LeaveClub") return !isOwner;
    if (OWNER_ONLY.includes(option.action)) return isOwner;
    if (ADMIN_ONLY.includes(option.action)) return isOwner || isAdmin;
    return true;
  });

  const handleLeavePress = () => {
    Alert.alert(
      "Leave Club",
      `Are you sure you want to leave "${club?.clubName}"? You keep your places in its leagues and tournaments.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            try {
              setLeaving(true);
              await leaveClub({ clubId, member: currentUser });
              navigation.goBack();
            } catch (error) {
              Alert.alert("Error", "Failed to leave club. Please try again.");
              console.error("Leave club error:", error);
            } finally {
              setLeaving(false);
            }
          },
        },
      ],
    );
  };

  const handleDeletePress = () => {
    Alert.alert(
      "Delete Club",
      `Are you sure you want to delete "${club?.clubName}"? This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setPassword("");
            setPasswordError("");
            setPasswordModalVisible(true);
          },
        },
      ],
    );
  };

  const handleConfirmDelete = async () => {
    if (!password.trim()) {
      setPasswordError("Please enter your password");
      return;
    }

    if (!currentUser?.email) {
      setPasswordError("Unable to verify your account.");
      return;
    }

    try {
      setDeleting(true);
      setPasswordError("");

      // Verifies password without relying on auth.currentUser hydration
      await signInWithEmailAndPassword(auth, currentUser.email, password);

      await deleteClub(clubId);
      setPasswordModalVisible(false);
      navigation.popToTop();
      navigation.navigate("Tabs", {
        screen: "Home",
        params: { screen: "HomeMain" },
      });
    } catch (error) {
      if (
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential"
      ) {
        setPasswordError("Incorrect password. Please try again.");
      } else {
        Alert.alert("Error", "Failed to delete club. Please try again.");
        console.error("Delete club error:", error);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handlePress = (action) => {
    if (action === "ClubPendingRequests") {
      navigation.navigate("ClubPendingRequests", { clubId });
      return;
    }
    if (action === "ClubPendingInvites") {
      navigation.navigate("ClubPendingInvites", { clubId });
      return;
    }
    if (action === "DeleteClub") {
      handleDeletePress();
      return;
    }
    if (action === "LeaveClub") {
      handleLeavePress();
      return;
    }
    navigation.navigate(action, {
      clubId,
      club,
      collectionName: COLLECTION_NAMES.clubs,
    });
  };

  return (
    <Container>
      <StatusBarSpacer />
      <Modal
        transparent
        animationType="fade"
        visible={passwordModalVisible}
        onRequestClose={() => !deleting && setPasswordModalVisible(false)}
      >
        <BlurView style={styles.blurContainer} intensity={50} tint="dark">
          <PasswordModal>
            <PasswordTitle>Confirm Deletion</PasswordTitle>
            <PasswordSubtitle>
              Enter your password to permanently delete this club
            </PasswordSubtitle>
            <PasswordInput
              testID="delete-club-password"
              placeholder="Enter password"
              placeholderTextColor="#666"
              secureTextEntry
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setPasswordError("");
              }}
              autoFocus
            />
            {passwordError ? (
              <PasswordError>{passwordError}</PasswordError>
            ) : null}
            <ModalButtonRow>
              <ModalCancelButton
                onPress={() => setPasswordModalVisible(false)}
                disabled={deleting}
              >
                <ModalCancelText>Cancel</ModalCancelText>
              </ModalCancelButton>
              <ModalDeleteButton
                onPress={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <ModalDeleteText>Delete</ModalDeleteText>
                )}
              </ModalDeleteButton>
            </ModalButtonRow>
          </PasswordModal>
        </BlurView>
      </Modal>

      <Header>
        <BackButton onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle>Club Settings</HeaderTitle>
        <View style={{ width: 24 }} />
      </Header>

      <MenuList>
        {filteredMenuOptions.map((option) => (
          <MenuItem
            key={option.label}
            testID={`club-settings-${option.action}`}
            disabled={leaving}
            onPress={() => handlePress(option.action)}
          >
            <LeftContainer>
              <Ionicons
                name={option.icon}
                size={20}
                color={option.color ?? "white"}
              />
              <MenuText style={{ color: option.color ?? "white" }}>
                {option.label}
              </MenuText>
            </LeftContainer>
            <Ionicons name="chevron-forward" size={18} color="#666" />
          </MenuItem>
        ))}
      </MenuList>
    </Container>
  );
};

const styles = StyleSheet.create({
  blurContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});

const Container = styled.View({
  flex: 1,
  backgroundColor: "rgb(3, 16, 31)",
  padding: 20,
});

const Header = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 30,
});

const HeaderTitle = styled.Text({
  color: "white",
  fontSize: 18,
  fontWeight: "bold",
});

const BackButton = styled.TouchableOpacity({});

const MenuList = styled.View({
  backgroundColor: "rgba(255, 255, 255, 0.1)",
  borderRadius: 12,
  paddingVertical: 10,
});

const MenuItem = styled.TouchableOpacity({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  paddingVertical: 15,
  paddingHorizontal: 20,
  borderBottomWidth: StyleSheet.hairlineWidth,
  borderBottomColor: "rgba(255, 255, 255, 0.1)",
});

const LeftContainer = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 15,
});

const MenuText = styled.Text({
  color: "white",
  fontSize: 16,
});

const PasswordModal = styled.View({
  backgroundColor: "rgb(3, 16, 31)",
  borderRadius: 16,
  padding: 24,
  width: "85%",
  borderWidth: 1,
  borderColor: "rgba(255, 59, 48, 0.3)",
});

const PasswordTitle = styled.Text({
  color: "white",
  fontSize: 18,
  fontWeight: "bold",
  marginBottom: 8,
});

const PasswordSubtitle = styled.Text({
  color: "#aaa",
  fontSize: 14,
  marginBottom: 20,
  lineHeight: "20px",
});

const PasswordInput = styled.TextInput({
  backgroundColor: "rgba(255, 255, 255, 0.08)",
  borderRadius: 8,
  padding: 12,
  color: "white",
  fontSize: 16,
  borderWidth: 1,
  borderColor: "rgba(255, 255, 255, 0.15)",
  marginBottom: 8,
});

const PasswordError = styled.Text({
  color: "#FF3B30",
  fontSize: 13,
  marginBottom: 12,
});

const ModalButtonRow = styled.View({
  flexDirection: "row",
  gap: 12,
  marginTop: 20,
});

const ModalCancelButton = styled.TouchableOpacity({
  flex: 1,
  padding: 14,
  borderRadius: 8,
  backgroundColor: "rgba(255, 255, 255, 0.08)",
  alignItems: "center",
});

const ModalCancelText = styled.Text({
  color: "white",
  fontSize: 16,
  fontWeight: "500",
});

const ModalDeleteButton = styled.TouchableOpacity({
  flex: 1,
  padding: 14,
  borderRadius: 8,
  backgroundColor: "#FF3B30",
  alignItems: "center",
});

const ModalDeleteText = styled.Text({
  color: "white",
  fontSize: 16,
  fontWeight: "bold",
});

export default ClubSettings;
