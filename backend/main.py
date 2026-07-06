import cv2
import json
import base64
import math
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import mediapipe as mp

app = FastAPI(title="Biomechanical AI Posture Core")

# Enable CORS cross-origin handshakes for frontend connectivity
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize optimized MediaPipe Pose Solution Engine
mp_pose = mp.solutions.pose
pose_engine = mp_pose.Pose(
    static_image_mode=False,
    model_complexity=1,  # Corresponds to optimized stable 30/33 point model layout
    enable_segmentation=False,
    min_detection_confidence=0.5,
    min_tracking_confidence=0.5
)

class ChatRequest(BaseModel):
    text: str

# ------------------------------------------------------------------------
# MATHEMATICAL SKELETAL GEOMETRIC UTILITIES
# ------------------------------------------------------------------------
def calculate_joint_angle(p1, p2, p3):
    """Calculates the internal angle between three joints (e.g. Shoulder->Elbow->Wrist)"""
    a = np.array([p1[0], p1[1]])
    b = np.array([p2[0], p2[1]]) # Vertex joint
    c = np.array([p3[0], p3[1]])
    
    radians = np.arctan2(c[1]-b[1], c[0]-b[0]) - np.arctan2(a[1]-b[1], a[0]-b[0])
    angle = np.abs(radians * 180.0 / np.pi)
    if angle > 180.0:
        angle = 360.0 - angle
    return angle

def analyze_full_body_alignment(landmarks):
    """
    Evaluates global biomechanical posture anomalies from the pixel grid matrix
    Returns: Tuple of (feedback_string, stage_metrics_dictionary)
    """
    # Map raw land-points 
    l_shoulder = [landmarks[mp_pose.PoseLandmark.LEFT_SHOULDER.value].x, landmarks[mp_pose.PoseLandmark.LEFT_SHOULDER.value].y]
    r_shoulder = [landmarks[mp_pose.PoseLandmark.RIGHT_SHOULDER.value].x, landmarks[mp_pose.PoseLandmark.RIGHT_SHOULDER.value].y]
    
    l_hip = [landmarks[mp_pose.PoseLandmark.LEFT_HIP.value].x, landmarks[mp_pose.PoseLandmark.LEFT_HIP.value].y]
    r_hip = [landmarks[mp_pose.PoseLandmark.RIGHT_HIP.value].x, landmarks[mp_pose.PoseLandmark.RIGHT_HIP.value].y]
    
    l_knee = [landmarks[mp_pose.PoseLandmark.LEFT_KNEE.value].x, landmarks[mp_pose.PoseLandmark.LEFT_KNEE.value].y]
    l_ankle = [landmarks[mp_pose.PoseLandmark.LEFT_ANKLE.value].x, landmarks[mp_pose.PoseLandmark.LEFT_ANKLE.value].y]
    
    r_knee = [landmarks[mp_pose.PoseLandmark.RIGHT_KNEE.value].x, landmarks[mp_pose.PoseLandmark.RIGHT_KNEE.value].y]
    r_ankle = [landmarks[mp_pose.PoseLandmark.RIGHT_ANKLE.value].x, landmarks[mp_pose.PoseLandmark.RIGHT_ANKLE.value].y]

    # 1. Evaluate Spine Alignment Angle (Midpoint of shoulders to Midpoint of hips relative to true vertical)
    mid_shoulder_x = (l_shoulder[0] + r_shoulder[0]) / 2
    mid_shoulder_y = (l_shoulder[1] + r_shoulder[1]) / 2
    mid_hip_x = (l_hip[0] + r_hip[0]) / 2
    mid_hip_y = (l_hip[1] + r_hip[1]) / 2
    
    spine_dx = mid_shoulder_x - mid_hip_x
    spine_dy = mid_shoulder_y - mid_hip_y
    spine_angle_deviation = abs(math.atan2(spine_dx, spine_dy) * 180.0 / math.pi)

    # 2. Shoulder Symmetry Deviation (Delta Y height factor)
    shoulder_imbalance = abs(l_shoulder[1] - r_shoulder[1])
    
    # 3. Hip Alignment Level
    hip_tilt = abs(l_hip[1] - r_hip[1])

    # 4. Range of Motion angles
    left_knee_angle = calculate_joint_angle(l_hip, l_knee, l_ankle)
    right_knee_angle = calculate_joint_angle(r_hip, r_knee, r_ankle)
    mean_knee_angle = (left_knee_angle + right_knee_angle) / 2

    # Biomechanical Feedback Evaluation Tree
    feedbacks = []
    
    if spine_angle_deviation > 12.0:
        feedbacks.append("⚠️ Lateral Spine Deviation Detected! Align center.")
    if shoulder_imbalance > 0.04:
        feedbacks.append("⚠️ Shoulders Uneven! Level out collarbone axis.")
    if hip_tilt > 0.03:
        feedbacks.append("⚠️ Pelvic Tilt Detected! Check balance distribution.")
        
    if not feedbacks:
        feedbacks.append("✅ Excellent Biomechanical Structural Posture.")

    # Determine dynamic operational state phase indicator
    movement_stage = "standing"
    if mean_knee_angle < 140:
        movement_stage = "flexion (down)"
    elif mean_knee_angle >= 140 and mean_knee_angle < 170:
        movement_stage = "extension (moving)"

    return " | ".join(feedbacks), movement_stage, int(mean_knee_angle)

# ------------------------------------------------------------------------
# LIVE CORE WEBCAM PIPELINE VIA WEBSOCKET CONNECTORS
# ------------------------------------------------------------------------
@app.websocket("/ws/fitness")
async def websocket_fitness_endpoint(websocket: WebSocket):
    await websocket.accept()
    print("🚀 Live Webcam Posture Streaming Channel Connected.")
    
    # Track localized operational state metrics inside connection runtime context
    rep_counter = 0
    current_direction_state = "up" # "up" or "down"
    
    try:
        while True:
            # Receive text matrix dictionary payload from UI App clients
            data_payload = await websocket.receive_text()
            json_data = json.loads(data_payload)
            
            exercise_mode = json_data.get("mode", "squat")
            base64_image_data = json_data.get("image", "")
            
            if not base64_image_data:
                continue
                
            # Strip off header metadata tags from browsers if present
            if "," in base64_image_data:
                base64_image_data = base64_image_data.split(",")[1]
                
            # Convert raw string chunk back to native structural binary arrays
            image_bytes = base64.b64decode(base64_image_data)
            np_array = np.frombuffer(image_bytes, dtype=np.uint8)
            frame = cv2.imdecode(np_array, cv2.IMREAD_COLOR)
            
            if frame is None:
                continue
                
            # Convert channel configuration layout from BGR mapping to RGB for MediaPipe inference
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            results = pose_engine.process(rgb_frame)
            
            # Formulate response objects default fallback state
            response_package = {
                "count": rep_counter,
                "stage": current_direction_state,
                "feedback": "Position full body clearly inside frame visibility grid..."
            }
            
            if results.pose_landmarks:
                landmarks = results.pose_landmarks.landmark
                
                # Run whole body geometric vector tracking calculations
                feedback, stage_phase, core_joint_angle = analyze_full_body_alignment(landmarks)
                
                # Handle dynamic rep counting mechanics based on knee kinematics
                if exercise_mode == "squat":
                    if core_joint_angle < 110 and current_direction_state == "up":
                        current_direction_state = "down"
                    elif core_joint_angle > 160 and current_direction_state == "down":
                        current_direction_state = "up"
                        rep_counter += 1
                
                response_package["count"] = rep_counter
                response_package["stage"] = stage_phase if exercise_mode == "squat" else current_direction_state
                response_package["feedback"] = feedback
                
            # Pipe telemetry response logs back up through the websocket channel
            await websocket.send_text(json.dumps(response_package))
            
    except WebSocketDisconnect:
        print("🛑 Live Posture Tracking Channel Disconnected Cleanly.")
    except Exception as e:
        print(f"❌ Core Error executing runtime pipeline tracking node: {str(e)}")

# ------------------------------------------------------------------------
# STANDARD MULTI-MODAL BACKEND ENDPOINTS HOOKS
# ------------------------------------------------------------------------
@app.post("/api/chat")
async def chat_node(request: ChatRequest):
    return {"response": f"AI Engine Processing Context: Recieved text command request input '{request.text}' successfully."}

@app.post("/api/image")
async def vision_node(file: UploadFile = File(...)):
    return {"analysis": f"Vision Module parsed binary file descriptor: '{file.filename}' structure successfully."}

@app.post("/api/audio")
async def whisper_audio_node(file: UploadFile = File(...)):
    return {"transcription": "Synthesized voice tracking buffer blocks successfully."}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)